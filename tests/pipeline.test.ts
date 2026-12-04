import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { LabDatabase } from '../src/storage/db.js';
import { SecurityLabOrchestrator } from '../src/core/orchestrator.js';

describe('end-to-end benchmark pipeline & security invariants', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs the 12-sample benchmark, slashes false positives, and never persists plaintext secrets', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web3-ai-sec-lab-'));
    tempDirs.push(tmpDir);

    const config = loadConfig({
      DATA_DIR: tmpDir,
      VERIFICATION_MODE: 'mock',
      AI_API_KEY: '',
      GITHUB_ALLOWED_REPOS: 'my-org/authorized-demo'
    });

    const db = new LabDatabase(config.dbPath);
    const orchestrator = new SecurityLabOrchestrator(config, db);

    try {
      const { job, findings } = await orchestrator.runScan({
        sourceType: 'benchmark-lab',
        verificationMode: 'mock'
      });

      expect(job.status).toBe('completed');
      expect(job.totalFilesScanned).toBe(12);
      expect(job.totalCandidates).toBe(12);
      expect(job.truePositives).toBe(6);
      expect(job.falsePositives).toBe(6);
      expect(job.activeTargetsFound).toBe(6);

      expect(job.benchmark).toBeDefined();
      expect(job.benchmark!.regexBaseline.fp).toBe(6);
      expect(job.benchmark!.aiSemantic.fp).toBe(0);
      expect(job.benchmark!.aiSemantic.precision).toBe(1);
      expect(job.benchmark!.aiSemantic.recall).toBe(1);
      expect(job.benchmark!.falsePositiveReductionPct).toBe(100);

      // SECURITY INVARIANT: Raw secrets must NEVER appear in persisted findings or CSV export
      const serialized = JSON.stringify(findings);
      const csv = db.exportFindingsCsv({ jobId: job.id });
      const forbiddenRawSecrets = [
        'letter advice cage absurd amount doctor acoustic avoid letter advice cage above',
        '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
        '7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
        'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j',
        'DeskProd!2026#91'
      ];

      for (const secret of forbiddenRawSecrets) {
        expect(serialized).not.toContain(secret);
        expect(csv).not.toContain(secret);
      }

      // SECURITY INVARIANT: Unlisted GitHub repositories must be rejected
      await expect(
        orchestrator.runScan({
          sourceType: 'github-repo',
          target: 'someone-else/unauthorized-repo'
        })
      ).rejects.toThrow(/GITHUB_ALLOWED_REPOS/);
    } finally {
      db.close();
    }
  });
});
