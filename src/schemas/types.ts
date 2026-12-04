import { z } from 'zod';

export type SecretType =
  | 'bip39_mnemonic'
  | 'evm_private_key'
  | 'tron_private_key'
  | 'binance_api_pair'
  | 'okx_api_pair'
  | 'generic_hex_secret';

export type VerificationMode = 'mock' | 'testnet' | 'readonly-mainnet';

export type ScanSourceType = 'benchmark-lab' | 'local-dir' | 'github-repo';

export type RiskLevel = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type Verdict = 'true_positive' | 'false_positive' | 'uncertain';

export type GroundTruthLabel = 'true_positive' | 'false_positive';

export type VerifierTarget = 'tron' | 'evm' | 'binance' | 'okx';

export interface ModuleManifest {
  id: string;
  name: string;
  category: 'scanner' | 'chain' | 'exchange' | 'bridge';
  version: string;
  description: string;
  readOnly: boolean;
  supportedSecretTypes: SecretType[];
  capabilities: string[];
}

export interface ScannedDocument {
  sourceType: ScanSourceType;
  location: string;
  filePath: string;
  content: string;
  sampleId?: string;
  expectedLabel?: GroundTruthLabel;
  sampleCategory?: string;
}

/**
 * Ephemeral in-memory candidate object.
 * SECURITY INVARIANT: Never persist, log, or serialize `rawSecret`, `secondarySecret`,
 * or `passphrase` outside active in-memory verification.
 */
export interface RawSecretCandidate {
  sourceType: ScanSourceType;
  location: string;
  filePath: string;
  lineNumber: number;
  ruleName: string;
  secretType: SecretType;
  rawSecret: string;
  secondarySecret?: string;
  passphrase?: string;
  contextSnippet: string;
  sampleId?: string;
  expectedLabel?: GroundTruthLabel;
  sampleCategory?: string;
}

export interface RedactedSecret {
  fingerprint: string;
  maskedPreview: string;
  secretType: SecretType;
  secondaryFingerprint?: string;
  secondaryMaskedPreview?: string;
}

export interface EntropyMetrics {
  shannonEntropy: number;
  normalizedEntropy: number;
  length: number;
  uniqueChars: number;
  charsetClass: 'hex' | 'mnemonic' | 'alphanumeric' | 'mixed';
  isWeakPattern: boolean;
  weakReason?: string;
}

export const AiClassificationSchema = z.object({
  verdict: z.enum(['true_positive', 'false_positive', 'uncertain']),
  confidence: z.number().min(0).max(1),
  riskLevel: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  reasoning: z.string().min(1)
});

export interface AiClassification {
  verdict: Verdict;
  confidence: number;
  riskLevel: RiskLevel;
  reasoning: string;
  provider: string;
  model: string;
  latencyMs: number;
  usedFallback: boolean;
}

export interface TokenBalanceSummary {
  symbol: string;
  balance: string;
  contractAddress?: string;
}

export interface VerificationResult {
  target: VerifierTarget;
  network: string;
  mode: VerificationMode;
  status:
    | 'active_with_balance'
    | 'active_zero_balance'
    | 'valid_credentials'
    | 'invalid'
    | 'skipped'
    | 'error';
  derivedAddress?: string;
  derivationPath?: string;
  nativeSymbol?: string;
  nativeBalance?: string;
  usdEstimate?: number;
  tokenSummary?: TokenBalanceSummary[];
  txCount?: number;
  permissions?: string[];
  highRiskPermissions?: string[];
  metadata?: Record<string, unknown>;
  checkedAt: string;
  latencyMs: number;
  errorMessage?: string;
}

export interface PersistedFinding {
  id: string;
  jobId: string;
  sourceType: ScanSourceType;
  location: string;
  filePath: string;
  lineNumber: number;
  ruleName: string;
  sampleId?: string;
  expectedLabel?: GroundTruthLabel;
  sampleCategory?: string;
  redacted: RedactedSecret;
  redactedContext: string;
  entropy: EntropyMetrics;
  ai: AiClassification;
  verifications: VerificationResult[];
  overallRisk: RiskLevel;
  createdAt: string;
}

export interface ConfusionMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
}

export interface BenchmarkMetrics {
  totalDocuments: number;
  totalCandidates: number;
  labeledSamples: number;
  regexBaseline: ConfusionMetrics;
  aiSemantic: ConfusionMetrics;
  falsePositiveReductionPct: number;
}

export interface ScanJobRecord {
  id: string;
  sourceType: ScanSourceType;
  target: string;
  status: 'running' | 'completed' | 'failed';
  verificationMode: VerificationMode;
  aiMode: 'cloud-llm' | 'heuristic-fallback';
  startedAt: string;
  completedAt?: string;
  totalFilesScanned: number;
  totalCandidates: number;
  truePositives: number;
  falsePositives: number;
  uncertainCount: number;
  activeTargetsFound: number;
  benchmark?: BenchmarkMetrics;
  error?: string;
}

export interface LegacyTronServiceStatus {
  url: string;
  reachable: boolean;
  stats?: {
    totalGenerated?: number;
    totalWithBalance?: number;
    startTime?: string;
    lastActivity?: string | null;
    runningTime?: string;
  };
  walletCount?: number;
  checkedAt: string;
  error?: string;
}

export interface ScanRequestInput {
  sourceType: ScanSourceType;
  target?: string;
  verificationMode?: VerificationMode;
  useCloudAi?: boolean;
}

export interface ScannerPlugin {
  manifest: ModuleManifest;
  collect(target?: string): Promise<ScannedDocument[]>;
}

export interface VerifierPlugin {
  manifest: ModuleManifest;
  supports(secretType: SecretType): boolean;
  verify(candidate: RawSecretCandidate, mode: VerificationMode): Promise<VerificationResult>;
}
