import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../../src/config/env.js';
import type {
  GroundTruthLabel,
  ModuleManifest,
  ScannedDocument,
  ScannerPlugin
} from '../../src/schemas/types.js';
import manifestJson from './module.manifest.json' with { type: 'json' };

const ALLOWED_EXTENSIONS = new Set([
  '.env',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.yml',
  '.yaml',
  '.toml',
  '.py',
  '.sol',
  '.md',
  '.txt',
  '.cfg',
  '.ini'
]);

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  'data'
]);

const MAX_FILE_BYTES = 256 * 1024;

interface BenchmarkFileSchema {
  datasetVersion: string;
  samples: Array<{
    sampleId: string;
    category: string;
    expectedLabel: GroundTruthLabel;
    filePath: string;
    content: string;
  }>;
}

export class GitHubAndLabScanner implements ScannerPlugin {
  readonly manifest: ModuleManifest = manifestJson as ModuleManifest;

  constructor(private readonly config: AppConfig) {}

  async collect(target?: string): Promise<ScannedDocument[]> {
    return this.collectBenchmarkLab(target);
  }

  async collectBenchmarkLab(datasetPath?: string): Promise<ScannedDocument[]> {
    const resolved = path.resolve(
      process.cwd(),
      datasetPath || 'datasets/benchmark-lab/samples.json'
    );
    const raw = fs.readFileSync(resolved, 'utf8');
    const parsed = JSON.parse(raw) as BenchmarkFileSchema;

    return parsed.samples.map((sample) => ({
      sourceType: 'benchmark-lab',
      location: `benchmark-lab@${parsed.datasetVersion}`,
      filePath: sample.filePath,
      content: sample.content,
      sampleId: sample.sampleId,
      expectedLabel: sample.expectedLabel,
      sampleCategory: sample.category
    }));
  }

  async collectLocalDirectory(targetDir: string): Promise<ScannedDocument[]> {
    const resolvedTarget = path.resolve(process.cwd(), targetDir);
    const isAllowed = this.config.localScanAllowedPaths.some(
      (allowedRoot) =>
        resolvedTarget === allowedRoot ||
        resolvedTarget.startsWith(allowedRoot + path.sep)
    );

    if (!isAllowed) {
      throw new Error(
        `Local scan path "${targetDir}" is outside LOCAL_SCAN_ALLOWED_PATHS allowlist.`
      );
    }

    if (!fs.existsSync(resolvedTarget)) {
      throw new Error(`Local scan path does not exist: ${resolvedTarget}`);
    }

    const documents: ScannedDocument[] = [];
    const walk = (dir: string): void => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (documents.length >= 100) return;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!IGNORED_DIRS.has(entry.name)) {
            walk(fullPath);
          }
          continue;
        }

        if (!this.isScannableFilename(entry.name)) continue;
        const stat = fs.statSync(fullPath);
        if (stat.size === 0 || stat.size > MAX_FILE_BYTES) continue;

        documents.push({
          sourceType: 'local-dir',
          location: resolvedTarget,
          filePath: path.relative(resolvedTarget, fullPath),
          content: fs.readFileSync(fullPath, 'utf8')
        });
      }
    };

    const stat = fs.statSync(resolvedTarget);
    if (stat.isFile()) {
      documents.push({
        sourceType: 'local-dir',
        location: path.dirname(resolvedTarget),
        filePath: path.basename(resolvedTarget),
        content: fs.readFileSync(resolvedTarget, 'utf8')
      });
    } else {
      walk(resolvedTarget);
    }

    return documents;
  }

  /**
   * Scan a single explicitly allowlisted GitHub repository (`owner/repo`).
   * Unlisted third-party repositories are strictly rejected by design.
   */
  async collectAuthorizedGitHubRepo(repoSlug: string): Promise<ScannedDocument[]> {
    const normalized = repoSlug.trim().toLowerCase();
    if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(normalized)) {
      throw new Error(`Invalid GitHub repository format "${repoSlug}". Expected "owner/repo".`);
    }

    if (!this.config.github.allowedRepos.includes(normalized)) {
      throw new Error(
        `Repository "${repoSlug}" is not in GITHUB_ALLOWED_REPOS allowlist. Only explicitly authorized/self-owned repositories can be scanned.`
      );
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'web3-ai-sec-lab/0.1.0'
    };
    if (this.config.github.token) {
      headers.Authorization = `Bearer ${this.config.github.token}`;
    }

    const treeUrl = `https://api.github.com/repos/${normalized}/git/trees/HEAD?recursive=1`;
    const treeRes = await fetch(treeUrl, { headers });
    if (!treeRes.ok) {
      throw new Error(`GitHub tree API failed (${treeRes.status}): ${await treeRes.text()}`);
    }

    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path: string; type: string; size?: number; url: string }>;
    };

    const blobs = (treeData.tree ?? [])
      .filter(
        (item) =>
          item.type === 'blob' &&
          (item.size ?? 0) > 0 &&
          (item.size ?? 0) <= MAX_FILE_BYTES &&
          this.isScannableFilename(path.basename(item.path))
      )
      .slice(0, this.config.github.maxFilesPerRepo);

    const documents: ScannedDocument[] = [];
    for (const blob of blobs) {
      const contentUrl = `https://api.github.com/repos/${normalized}/contents/${encodeURIComponent(
        blob.path
      ).replace(/%2F/g, '/')}`;
      const res = await fetch(contentUrl, { headers });
      if (!res.ok) continue;

      const payload = (await res.json()) as { content?: string; encoding?: string };
      if (!payload.content || payload.encoding !== 'base64') continue;

      const decoded = Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8');
      documents.push({
        sourceType: 'github-repo',
        location: `github.com/${normalized}`,
        filePath: blob.path,
        content: decoded
      });
    }

    return documents;
  }

  private isScannableFilename(fileName: string): boolean {
    const lower = fileName.toLowerCase();
    if (lower.startsWith('.env')) return true;
    const ext = path.extname(lower);
    return ALLOWED_EXTENSIONS.has(ext);
  }
}
