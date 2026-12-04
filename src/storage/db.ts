import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type {
  BenchmarkMetrics,
  PersistedFinding,
  RiskLevel,
  ScanJobRecord,
  SecretType,
  Verdict
} from '../schemas/types.js';

export interface FindingFilters {
  jobId?: string;
  verdict?: Verdict;
  riskLevel?: RiskLevel;
  secretType?: SecretType;
  limit?: number;
}

export interface OverviewStats {
  totalJobs: number;
  totalFindings: number;
  truePositives: number;
  falsePositives: number;
  uncertainCount: number;
  activeTargetsFound: number;
  bySecretType: Record<string, number>;
  byRiskLevel: Record<string, number>;
  latestBenchmark?: BenchmarkMetrics;
}

export class LabDatabase {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scan_jobs (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        target TEXT NOT NULL,
        status TEXT NOT NULL,
        verification_mode TEXT NOT NULL,
        ai_mode TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        total_files_scanned INTEGER NOT NULL DEFAULT 0,
        total_candidates INTEGER NOT NULL DEFAULT 0,
        true_positives INTEGER NOT NULL DEFAULT 0,
        false_positives INTEGER NOT NULL DEFAULT 0,
        uncertain_count INTEGER NOT NULL DEFAULT 0,
        active_targets_found INTEGER NOT NULL DEFAULT 0,
        benchmark_json TEXT,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS findings (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        source_type TEXT NOT NULL,
        location TEXT NOT NULL,
        file_path TEXT NOT NULL,
        line_number INTEGER NOT NULL,
        rule_name TEXT NOT NULL,
        sample_id TEXT,
        expected_label TEXT,
        sample_category TEXT,
        secret_type TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        masked_preview TEXT NOT NULL,
        redacted_json TEXT NOT NULL,
        redacted_context TEXT NOT NULL,
        entropy_json TEXT NOT NULL,
        ai_verdict TEXT NOT NULL,
        ai_confidence REAL NOT NULL,
        ai_json TEXT NOT NULL,
        verifications_json TEXT NOT NULL,
        overall_risk TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES scan_jobs(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_findings_job_id ON findings(job_id);
      CREATE INDEX IF NOT EXISTS idx_findings_verdict ON findings(ai_verdict);
      CREATE INDEX IF NOT EXISTS idx_findings_risk ON findings(overall_risk);
      CREATE INDEX IF NOT EXISTS idx_findings_type ON findings(secret_type);
    `);
  }

  createJob(job: ScanJobRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO scan_jobs (
        id, source_type, target, status, verification_mode, ai_mode,
        started_at, completed_at, total_files_scanned, total_candidates,
        true_positives, false_positives, uncertain_count, active_targets_found,
        benchmark_json, error
      ) VALUES (
        @id, @sourceType, @target, @status, @verificationMode, @aiMode,
        @startedAt, @completedAt, @totalFilesScanned, @totalCandidates,
        @truePositives, @falsePositives, @uncertainCount, @activeTargetsFound,
        @benchmarkJson, @error
      )
    `);
    stmt.run({
      id: job.id,
      sourceType: job.sourceType,
      target: job.target,
      status: job.status,
      verificationMode: job.verificationMode,
      aiMode: job.aiMode,
      startedAt: job.startedAt,
      completedAt: job.completedAt ?? null,
      totalFilesScanned: job.totalFilesScanned,
      totalCandidates: job.totalCandidates,
      truePositives: job.truePositives,
      falsePositives: job.falsePositives,
      uncertainCount: job.uncertainCount,
      activeTargetsFound: job.activeTargetsFound,
      benchmarkJson: job.benchmark ? JSON.stringify(job.benchmark) : null,
      error: job.error ?? null
    });
  }

  completeJob(job: ScanJobRecord): void {
    const stmt = this.db.prepare(`
      UPDATE scan_jobs SET
        status = @status,
        completed_at = @completedAt,
        total_files_scanned = @totalFilesScanned,
        total_candidates = @totalCandidates,
        true_positives = @truePositives,
        false_positives = @falsePositives,
        uncertain_count = @uncertainCount,
        active_targets_found = @activeTargetsFound,
        benchmark_json = @benchmarkJson,
        error = @error
      WHERE id = @id
    `);
    stmt.run({
      id: job.id,
      status: job.status,
      completedAt: job.completedAt ?? new Date().toISOString(),
      totalFilesScanned: job.totalFilesScanned,
      totalCandidates: job.totalCandidates,
      truePositives: job.truePositives,
      falsePositives: job.falsePositives,
      uncertainCount: job.uncertainCount,
      activeTargetsFound: job.activeTargetsFound,
      benchmarkJson: job.benchmark ? JSON.stringify(job.benchmark) : null,
      error: job.error ?? null
    });
  }

  insertFinding(finding: PersistedFinding): void {
    const stmt = this.db.prepare(`
      INSERT INTO findings (
        id, job_id, source_type, location, file_path, line_number, rule_name,
        sample_id, expected_label, sample_category, secret_type, fingerprint,
        masked_preview, redacted_json, redacted_context, entropy_json,
        ai_verdict, ai_confidence, ai_json, verifications_json, overall_risk, created_at
      ) VALUES (
        @id, @jobId, @sourceType, @location, @filePath, @lineNumber, @ruleName,
        @sampleId, @expectedLabel, @sampleCategory, @secretType, @fingerprint,
        @maskedPreview, @redactedJson, @redactedContext, @entropyJson,
        @aiVerdict, @aiConfidence, @aiJson, @verificationsJson, @overallRisk, @createdAt
      )
    `);
    stmt.run({
      id: finding.id,
      jobId: finding.jobId,
      sourceType: finding.sourceType,
      location: finding.location,
      filePath: finding.filePath,
      lineNumber: finding.lineNumber,
      ruleName: finding.ruleName,
      sampleId: finding.sampleId ?? null,
      expectedLabel: finding.expectedLabel ?? null,
      sampleCategory: finding.sampleCategory ?? null,
      secretType: finding.redacted.secretType,
      fingerprint: finding.redacted.fingerprint,
      maskedPreview: finding.redacted.maskedPreview,
      redactedJson: JSON.stringify(finding.redacted),
      redactedContext: finding.redactedContext,
      entropyJson: JSON.stringify(finding.entropy),
      aiVerdict: finding.ai.verdict,
      aiConfidence: finding.ai.confidence,
      aiJson: JSON.stringify(finding.ai),
      verificationsJson: JSON.stringify(finding.verifications),
      overallRisk: finding.overallRisk,
      createdAt: finding.createdAt
    });
  }

  listJobs(limit = 30): ScanJobRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM scan_jobs ORDER BY started_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapJobRow(row));
  }

  getJob(jobId: string): ScanJobRecord | null {
    const row = this.db
      .prepare('SELECT * FROM scan_jobs WHERE id = ?')
      .get(jobId) as Record<string, unknown> | undefined;
    return row ? this.mapJobRow(row) : null;
  }

  listFindings(filters: FindingFilters = {}): PersistedFinding[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.jobId) {
      clauses.push('job_id = ?');
      params.push(filters.jobId);
    }
    if (filters.verdict) {
      clauses.push('ai_verdict = ?');
      params.push(filters.verdict);
    }
    if (filters.riskLevel) {
      clauses.push('overall_risk = ?');
      params.push(filters.riskLevel);
    }
    if (filters.secretType) {
      clauses.push('secret_type = ?');
      params.push(filters.secretType);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(filters.limit ?? 200, 1), 2000);
    params.push(limit);

    const rows = this.db
      .prepare(`SELECT * FROM findings ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params) as Array<Record<string, unknown>>;

    return rows.map((row) => this.mapFindingRow(row));
  }

  getOverviewStats(): OverviewStats {
    const totals = this.db
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM scan_jobs) AS totalJobs,
          COUNT(*) AS totalFindings,
          SUM(CASE WHEN ai_verdict = 'true_positive' THEN 1 ELSE 0 END) AS truePositives,
          SUM(CASE WHEN ai_verdict = 'false_positive' THEN 1 ELSE 0 END) AS falsePositives,
          SUM(CASE WHEN ai_verdict = 'uncertain' THEN 1 ELSE 0 END) AS uncertainCount
        FROM findings
      `)
      .get() as Record<string, number | null>;

    const activeRow = this.db
      .prepare('SELECT COALESCE(SUM(active_targets_found), 0) AS activeTargetsFound FROM scan_jobs')
      .get() as { activeTargetsFound: number };

    const typeRows = this.db
      .prepare('SELECT secret_type AS k, COUNT(*) AS c FROM findings GROUP BY secret_type')
      .all() as Array<{ k: string; c: number }>;

    const riskRows = this.db
      .prepare('SELECT overall_risk AS k, COUNT(*) AS c FROM findings GROUP BY overall_risk')
      .all() as Array<{ k: string; c: number }>;

    const latestBenchmarkRow = this.db
      .prepare(
        'SELECT benchmark_json FROM scan_jobs WHERE benchmark_json IS NOT NULL ORDER BY started_at DESC LIMIT 1'
      )
      .get() as { benchmark_json: string } | undefined;

    const bySecretType: Record<string, number> = {};
    for (const r of typeRows) bySecretType[r.k] = r.c;

    const byRiskLevel: Record<string, number> = {};
    for (const r of riskRows) byRiskLevel[r.k] = r.c;

    return {
      totalJobs: totals.totalJobs ?? 0,
      totalFindings: totals.totalFindings ?? 0,
      truePositives: totals.truePositives ?? 0,
      falsePositives: totals.falsePositives ?? 0,
      uncertainCount: totals.uncertainCount ?? 0,
      activeTargetsFound: activeRow.activeTargetsFound ?? 0,
      bySecretType,
      byRiskLevel,
      latestBenchmark: latestBenchmarkRow
        ? (JSON.parse(latestBenchmarkRow.benchmark_json) as BenchmarkMetrics)
        : undefined
    };
  }

  exportFindingsCsv(filters: FindingFilters = {}): string {
    const findings = this.listFindings({ ...filters, limit: 2000 });
    const headers = [
      'id',
      'job_id',
      'created_at',
      'source_type',
      'location',
      'file_path',
      'line_number',
      'rule_name',
      'secret_type',
      'fingerprint_sha256',
      'masked_preview',
      'shannon_entropy',
      'is_weak_pattern',
      'expected_label',
      'ai_verdict',
      'ai_confidence',
      'ai_provider',
      'overall_risk',
      'verification_targets',
      'derived_addresses',
      'balances_and_permissions'
    ];

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '');
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [headers.join(',')];
    for (const f of findings) {
      const targets = f.verifications.map((v) => `${v.target}:${v.status}`).join(' | ');
      const addresses = f.verifications
        .map((v) => v.derivedAddress)
        .filter(Boolean)
        .join(' | ');
      const summaries = f.verifications
        .map((v) => {
          if (v.nativeBalance !== undefined) {
            return `${v.target}(${v.network}): ${v.nativeBalance} ${v.nativeSymbol ?? ''}`.trim();
          }
          if (v.permissions?.length) {
            return `${v.target}(${v.network}): [${v.permissions.join(';')}]`;
          }
          return `${v.target}: ${v.status}`;
        })
        .join(' | ');

      lines.push(
        [
          f.id,
          f.jobId,
          f.createdAt,
          f.sourceType,
          f.location,
          f.filePath,
          f.lineNumber,
          f.ruleName,
          f.redacted.secretType,
          f.redacted.fingerprint,
          f.redacted.maskedPreview,
          f.entropy.shannonEntropy,
          f.entropy.isWeakPattern,
          f.expectedLabel ?? '',
          f.ai.verdict,
          f.ai.confidence,
          `${f.ai.provider}/${f.ai.model}`,
          f.overallRisk,
          targets,
          addresses,
          summaries
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
    return lines.join('\n');
  }

  close(): void {
    this.db.close();
  }

  private mapJobRow(row: Record<string, unknown>): ScanJobRecord {
    return {
      id: String(row.id),
      sourceType: row.source_type as ScanJobRecord['sourceType'],
      target: String(row.target),
      status: row.status as ScanJobRecord['status'],
      verificationMode: row.verification_mode as ScanJobRecord['verificationMode'],
      aiMode: row.ai_mode as ScanJobRecord['aiMode'],
      startedAt: String(row.started_at),
      completedAt: row.completed_at ? String(row.completed_at) : undefined,
      totalFilesScanned: Number(row.total_files_scanned),
      totalCandidates: Number(row.total_candidates),
      truePositives: Number(row.true_positives),
      falsePositives: Number(row.false_positives),
      uncertainCount: Number(row.uncertain_count),
      activeTargetsFound: Number(row.active_targets_found),
      benchmark: row.benchmark_json
        ? (JSON.parse(String(row.benchmark_json)) as BenchmarkMetrics)
        : undefined,
      error: row.error ? String(row.error) : undefined
    };
  }

  private mapFindingRow(row: Record<string, unknown>): PersistedFinding {
    return {
      id: String(row.id),
      jobId: String(row.job_id),
      sourceType: row.source_type as PersistedFinding['sourceType'],
      location: String(row.location),
      filePath: String(row.file_path),
      lineNumber: Number(row.line_number),
      ruleName: String(row.rule_name),
      sampleId: row.sample_id ? String(row.sample_id) : undefined,
      expectedLabel: row.expected_label
        ? (String(row.expected_label) as PersistedFinding['expectedLabel'])
        : undefined,
      sampleCategory: row.sample_category ? String(row.sample_category) : undefined,
      redacted: JSON.parse(String(row.redacted_json)),
      redactedContext: String(row.redacted_context),
      entropy: JSON.parse(String(row.entropy_json)),
      ai: JSON.parse(String(row.ai_json)),
      verifications: JSON.parse(String(row.verifications_json)),
      overallRisk: row.overall_risk as RiskLevel,
      createdAt: String(row.created_at)
    };
  }
}
