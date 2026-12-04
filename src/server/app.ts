import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { RiskLevel, SecretType, Verdict } from '../schemas/types.js';
import { LabDatabase } from '../storage/db.js';
import { SecurityLabOrchestrator } from '../core/orchestrator.js';

const ScanPayloadSchema = z.object({
  sourceType: z.enum(['benchmark-lab', 'local-dir', 'github-repo']).default('benchmark-lab'),
  target: z.string().optional(),
  verificationMode: z.enum(['mock', 'testnet', 'readonly-mainnet']).optional(),
  useCloudAi: z.boolean().optional()
});

export interface AppContext {
  app: Express;
  db: LabDatabase;
  orchestrator: SecurityLabOrchestrator;
}

export function createApp(config: AppConfig): AppContext {
  const db = new LabDatabase(config.dbPath);
  const orchestrator = new SecurityLabOrchestrator(config, db);
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );
  app.use(
    cors({
      origin: config.corsOrigins.includes('*') ? true : config.corsOrigins
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const webDir = path.resolve(process.cwd(), 'web');
  app.use(express.static(webDir));

  // Cloud-ready liveness & readiness probe
  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'web3-ai-sec-lab',
      version: '0.1.0',
      nodeEnv: config.nodeEnv,
      verificationMode: config.verificationMode,
      aiProvider: config.ai.enabled ? `${config.ai.model} (cloud)` : 'local-heuristic-fallback',
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString()
    });
  });

  // Safe non-sensitive runtime configuration summary for the dashboard
  app.get('/api/config/public', (_req: Request, res: Response) => {
    res.json({
      verificationMode: config.verificationMode,
      aiEnabled: config.ai.enabled,
      aiModel: config.ai.model,
      aiBaseUrl: config.ai.baseUrl,
      allowedGitHubRepos: config.github.allowedRepos,
      allowedLocalPaths: config.localScanAllowedPaths.map((p) => path.relative(process.cwd(), p) || '.'),
      networks: {
        tron: config.tron.network,
        evm: config.evm.network,
        binance: config.binance.baseUrl.includes('testnet') ? 'testnet' : 'mainnet-readonly',
        okx: config.okx.simulatedTrading ? 'demo-simulated' : 'mainnet-readonly'
      }
    });
  });

  // Pluggable module registry inspection
  app.get('/api/modules', (_req: Request, res: Response) => {
    res.json({
      modules: orchestrator.registry.getManifests()
    });
  });

  // Dashboard overview KPIs
  app.get('/api/overview', async (_req: Request, res: Response) => {
    const stats = db.getOverviewStats();
    const legacyTron = await orchestrator.registry.tronChain.getLegacyTronServiceStatus();
    res.json({
      stats,
      legacyTron,
      modulesCount: orchestrator.registry.getManifests().length
    });
  });

  // Standalone `chains/tron/standalone/` status endpoint
  app.get('/api/bridges/tron-legacy', async (_req: Request, res: Response) => {
    const status = await orchestrator.registry.tronChain.getLegacyTronServiceStatus();
    res.json(status);
  });

  // Trigger a scan (benchmark-lab / allowlisted local-dir / allowlisted github-repo)
  app.post('/api/scans', async (req: Request, res: Response) => {
    const parsed = ScanPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid scan request payload',
        details: parsed.error.flatten()
      });
      return;
    }

    try {
      const result = await orchestrator.runScan(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Scan execution failed'
      });
    }
  });

  app.get('/api/jobs', (req: Request, res: Response) => {
    const limit = Number(req.query.limit ?? 30);
    res.json({
      jobs: db.listJobs(Number.isFinite(limit) ? limit : 30)
    });
  });

  app.get('/api/jobs/:id', (req: Request, res: Response) => {
    const job = db.getJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    const findings = db.listFindings({ jobId: job.id, limit: 500 });
    res.json({ job, findings });
  });

  app.get('/api/findings', (req: Request, res: Response) => {
    const findings = db.listFindings({
      jobId: typeof req.query.jobId === 'string' && req.query.jobId ? req.query.jobId : undefined,
      verdict:
        typeof req.query.verdict === 'string' && req.query.verdict
          ? (req.query.verdict as Verdict)
          : undefined,
      riskLevel:
        typeof req.query.riskLevel === 'string' && req.query.riskLevel
          ? (req.query.riskLevel as RiskLevel)
          : undefined,
      secretType:
        typeof req.query.secretType === 'string' && req.query.secretType
          ? (req.query.secretType as SecretType)
          : undefined,
      limit: Number(req.query.limit ?? 200) || 200
    });
    res.json({ count: findings.length, findings });
  });

  // Academic dataset export (strictly redacted)
  app.get('/api/export', (req: Request, res: Response) => {
    const format = String(req.query.format ?? 'json').toLowerCase();
    const jobId = typeof req.query.jobId === 'string' && req.query.jobId ? req.query.jobId : undefined;

    if (format === 'csv') {
      const csv = db.exportFindingsCsv({ jobId });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="web3-ai-sec-lab-findings.csv"');
      res.send(csv);
      return;
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      notice: 'All sensitive credential fields are SHA-256 fingerprinted and masked.',
      overview: db.getOverviewStats(),
      findings: db.listFindings({ jobId, limit: 2000 })
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="web3-ai-sec-lab-findings.json"');
    res.send(JSON.stringify(payload, null, 2));
  });

  return { app, db, orchestrator };
}
