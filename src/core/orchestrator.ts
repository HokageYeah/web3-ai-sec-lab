import crypto from 'node:crypto';
import type { AppConfig } from '../config/env.js';
import type {
  PersistedFinding,
  RiskLevel,
  ScanJobRecord,
  ScanRequestInput,
  ScannedDocument,
  VerificationMode,
  VerificationResult
} from '../schemas/types.js';
import { LabDatabase } from '../storage/db.js';
import { extractCandidatesWithRegex } from '../ai/regex-baseline.js';
import { SemanticClassifier } from '../ai/semantic-classifier.js';
import { evaluateBenchmark } from '../ai/evaluator.js';
import { analyzeEntropy } from '../utils/entropy.js';
import { buildRedactedSecret, redactContextSnippet } from '../utils/redact.js';
import { ModuleRegistry } from './registry.js';

function computeOverallRisk(
  aiRisk: RiskLevel,
  verdict: string,
  verifications: VerificationResult[]
): RiskLevel {
  if (verdict === 'false_positive') return 'info';

  const hasActiveBalance = verifications.some((v) => v.status === 'active_with_balance');
  const hasHighRiskPerms = verifications.some(
    (v) => (v.highRiskPermissions?.length ?? 0) > 0 && (v.status === 'valid_credentials' || v.status === 'active_with_balance')
  );

  if (hasActiveBalance || hasHighRiskPerms) return 'critical';

  const hasValidCreds = verifications.some((v) => v.status === 'valid_credentials');
  if (hasValidCreds) return 'high';

  return aiRisk;
}

export class SecurityLabOrchestrator {
  readonly registry: ModuleRegistry;
  readonly classifier: SemanticClassifier;

  constructor(
    private readonly config: AppConfig,
    private readonly db: LabDatabase
  ) {
    this.registry = new ModuleRegistry(config);
    this.classifier = new SemanticClassifier(config);
  }

  async runScan(input: ScanRequestInput): Promise<{
    job: ScanJobRecord;
    findings: PersistedFinding[];
  }> {
    const mode: VerificationMode = input.verificationMode ?? this.config.verificationMode;
    const allowCloudAi = input.useCloudAi ?? this.classifier.isCloudEnabled;
    const jobId = `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const targetLabel =
      input.target?.trim() ||
      (input.sourceType === 'benchmark-lab' ? 'datasets/benchmark-lab/samples.json' : '');

    const job: ScanJobRecord = {
      id: jobId,
      sourceType: input.sourceType,
      target: targetLabel,
      status: 'running',
      verificationMode: mode,
      aiMode: allowCloudAi && this.classifier.isCloudEnabled ? 'cloud-llm' : 'heuristic-fallback',
      startedAt: new Date().toISOString(),
      totalFilesScanned: 0,
      totalCandidates: 0,
      truePositives: 0,
      falsePositives: 0,
      uncertainCount: 0,
      activeTargetsFound: 0
    };

    this.db.createJob(job);

    try {
      const docs = await this.collectDocuments(input.sourceType, input.target);
      job.totalFilesScanned = docs.length;

      const candidates = extractCandidatesWithRegex(docs);
      job.totalCandidates = candidates.length;

      const persistedFindings: PersistedFinding[] = [];

      for (const candidate of candidates) {
        const redacted = buildRedactedSecret(
          candidate.rawSecret,
          candidate.secretType,
          candidate.secondarySecret
        );
        const redactedContext = redactContextSnippet(candidate.contextSnippet, [
          candidate.rawSecret,
          candidate.secondarySecret,
          candidate.passphrase
        ]);
        const entropy = analyzeEntropy(candidate.rawSecret, candidate.secretType);

        // SECURITY INVARIANT: Only redacted metadata & redacted context are sent to AI.
        const ai = await this.classifier.classify(
          {
            filePath: candidate.filePath,
            lineNumber: candidate.lineNumber,
            ruleName: candidate.ruleName,
            redacted,
            redactedContext,
            entropy
          },
          allowCloudAi
        );

        const verifications: VerificationResult[] = [];
        // Only run downstream read-only verifiers when AI does NOT filter it out as false_positive
        // (avoids wasting RPC/API calls on Hardhat keys, hashes, and doc placeholders).
        if (ai.verdict !== 'false_positive') {
          const applicableVerifiers = this.registry.getVerifiersFor(candidate.secretType);
          for (const verifier of applicableVerifiers) {
            const result = await verifier.verify(candidate, mode);
            verifications.push(result);
          }
        }

        const overallRisk = computeOverallRisk(ai.riskLevel, ai.verdict, verifications);

        const finding: PersistedFinding = {
          id: `fnd_${crypto.randomBytes(6).toString('hex')}`,
          jobId,
          sourceType: candidate.sourceType,
          location: candidate.location,
          filePath: candidate.filePath,
          lineNumber: candidate.lineNumber,
          ruleName: candidate.ruleName,
          sampleId: candidate.sampleId,
          expectedLabel: candidate.expectedLabel,
          sampleCategory: candidate.sampleCategory,
          redacted,
          redactedContext,
          entropy,
          ai,
          verifications,
          overallRisk,
          createdAt: new Date().toISOString()
        };

        this.db.insertFinding(finding);
        persistedFindings.push(finding);

        if (ai.verdict === 'true_positive') job.truePositives++;
        else if (ai.verdict === 'false_positive') job.falsePositives++;
        else job.uncertainCount++;

        const hasActive = verifications.some(
          (v) => v.status === 'active_with_balance' || v.status === 'valid_credentials'
        );
        if (hasActive) job.activeTargetsFound++;
      }

      job.benchmark = evaluateBenchmark(docs.length, persistedFindings);
      job.status = 'completed';
      job.completedAt = new Date().toISOString();
      this.db.completeJob(job);

      return { job, findings: persistedFindings };
    } catch (err) {
      job.status = 'failed';
      job.completedAt = new Date().toISOString();
      job.error = err instanceof Error ? err.message : String(err);
      this.db.completeJob(job);
      throw err;
    }
  }

  private async collectDocuments(
    sourceType: ScanRequestInput['sourceType'],
    target?: string
  ): Promise<ScannedDocument[]> {
    if (sourceType === 'benchmark-lab') {
      return this.registry.scanner.collectBenchmarkLab(target);
    }
    if (sourceType === 'local-dir') {
      if (!target) {
        throw new Error('local-dir scan requires a target directory path within LOCAL_SCAN_ALLOWED_PATHS.');
      }
      return this.registry.scanner.collectLocalDirectory(target);
    }
    if (sourceType === 'github-repo') {
      if (!target) {
        throw new Error('github-repo scan requires target in "owner/repo" format within GITHUB_ALLOWED_REPOS.');
      }
      return this.registry.scanner.collectAuthorizedGitHubRepo(target);
    }
    throw new Error(`Unsupported scan sourceType: ${String(sourceType)}`);
  }
}
