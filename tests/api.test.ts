import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/server/app.js';

describe('Express REST API & dashboard endpoints', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    for (const fn of cleanups.splice(0)) {
      await fn();
    }
  });

  it('serves /health, /api/modules, /api/scans, /api/findings, /api/export, and web UI', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web3-ai-sec-lab-api-'));
    cleanups.push(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

    const config = loadConfig({
      DATA_DIR: tmpDir,
      VERIFICATION_MODE: 'mock',
      AI_API_KEY: '',
      LEGACY_TRON_SERVICE_URL: 'http://127.0.0.1:59999'
    });

    const { app, db } = createApp(config);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    cleanups.push(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    });

    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/health`).then((r) => r.json());
    expect(health.status).toBe('ok');

    const html = await fetch(`${base}/`).then((r) => r.text());
    expect(html).toContain('Web3 AI Security Lab');

    const modules = await fetch(`${base}/api/modules`).then((r) => r.json());
    expect(modules.modules.map((m: { id: string }) => m.id)).toEqual(
      expect.arrayContaining([
        'github-scanner',
        'tron-chain',
        'evm-chain',
        'binance-exchange',
        'okx-exchange'
      ])
    );

    const scanRes = await fetch(`${base}/api/scans`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceType: 'benchmark-lab', verificationMode: 'mock' })
    });
    expect(scanRes.status).toBe(201);
    const scanData = await scanRes.json();
    expect(scanData.job.totalCandidates).toBe(12);

    const csv = await fetch(`${base}/api/export?format=csv`).then((r) => r.text());
    expect(csv).toContain('fingerprint_sha256');
    expect(csv).toContain('bip39_mnemonic');
    expect(csv).not.toContain('DeskProd!2026#91');
  });
});
