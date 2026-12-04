import crypto from 'node:crypto';
import type { AppConfig } from '../../src/config/env.js';
import type {
  ModuleManifest,
  RawSecretCandidate,
  SecretType,
  VerificationMode,
  VerificationResult,
  VerifierPlugin
} from '../../src/schemas/types.js';
import manifestJson from './module.manifest.json' with { type: 'json' };

export function signOkxRequest(
  timestampIso: string,
  method: string,
  requestPath: string,
  secretKey: string,
  body = ''
): string {
  const prehash = `${timestampIso}${method.toUpperCase()}${requestPath}${body}`;
  return crypto.createHmac('sha256', secretKey).update(prehash).digest('base64');
}

export class OkxExchangeVerifier implements VerifierPlugin {
  readonly manifest: ModuleManifest = manifestJson as ModuleManifest;

  constructor(private readonly config: AppConfig) {}

  supports(secretType: SecretType): boolean {
    return secretType === 'okx_api_pair';
  }

  async verify(
    candidate: RawSecretCandidate,
    mode: VerificationMode
  ): Promise<VerificationResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();

    if (!candidate.secondarySecret) {
      return {
        target: 'okx',
        network: this.config.okx.simulatedTrading ? 'okx-demo' : 'okx-live',
        mode,
        status: 'skipped',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: 'Missing paired OKX_SECRET_KEY'
      };
    }

    if (mode === 'mock') {
      const active = candidate.expectedLabel !== 'false_positive';
      if (!active) {
        return {
          target: 'okx',
          network: 'okx-demo-mock',
          mode: 'mock',
          status: 'invalid',
          permissions: [],
          highRiskPermissions: [],
          metadata: { simulated: true, reason: 'Template/placeholder OKX credentials' },
          checkedAt,
          latencyMs: Date.now() - started
        };
      }

      return {
        target: 'okx',
        network: 'okx-demo-mock',
        mode: 'mock',
        status: 'valid_credentials',
        nativeSymbol: 'USD',
        nativeBalance: '1850.20',
        usdEstimate: 1850.2,
        tokenSummary: [
          { symbol: 'USDT', balance: '1420.00' },
          { symbol: 'OKB', balance: '8.50' }
        ],
        permissions: ['READ', 'TRADE'],
        highRiskPermissions: ['TRADE'],
        metadata: {
          simulated: true,
          passphrasePresent: Boolean(candidate.passphrase),
          accountLevel: 'multi-currency-margin'
        },
        checkedAt,
        latencyMs: Date.now() - started
      };
    }

    if (!candidate.passphrase) {
      return {
        target: 'okx',
        network: this.config.okx.simulatedTrading ? 'okx-demo' : 'okx-live',
        mode,
        status: 'skipped',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: 'OKX v5 API requires OKX_PASSPHRASE for live/demo authentication'
      };
    }

    try {
      const requestPath = '/api/v5/account/balance';
      const timestamp = new Date().toISOString();
      const sign = signOkxRequest(timestamp, 'GET', requestPath, candidate.secondarySecret.trim());

      const headers: Record<string, string> = {
        'OK-ACCESS-KEY': candidate.rawSecret.trim(),
        'OK-ACCESS-SIGN': sign,
        'OK-ACCESS-TIMESTAMP': timestamp,
        'OK-ACCESS-PASSPHRASE': candidate.passphrase.trim(),
        'Content-Type': 'application/json',
        'User-Agent': 'web3-ai-sec-lab/0.1.0'
      };
      if (this.config.okx.simulatedTrading || mode === 'testnet') {
        headers['x-simulated-trading'] = '1';
      }

      const res = await fetch(`${this.config.okx.baseUrl}${requestPath}`, {
        method: 'GET',
        headers
      });

      const body = (await res.json()) as {
        code?: string;
        msg?: string;
        data?: Array<{
          totalEq?: string;
          details?: Array<{ ccy: string; eq: string; availBal: string }>;
        }>;
      };

      if (!res.ok || body.code !== '0') {
        return {
          target: 'okx',
          network: this.config.okx.simulatedTrading ? 'okx-demo' : 'okx-live',
          mode,
          status: 'invalid',
          checkedAt,
          latencyMs: Date.now() - started,
          errorMessage: body.msg || `OKX API HTTP ${res.status}`
        };
      }

      const acct = body.data?.[0];
      const totalEq = acct?.totalEq ? Number(acct.totalEq).toFixed(2) : '0.00';
      const tokenSummary = (acct?.details ?? [])
        .filter((d) => Number(d.eq) > 0)
        .slice(0, 8)
        .map((d) => ({ symbol: d.ccy, balance: Number(d.eq).toFixed(6) }));

      return {
        target: 'okx',
        network: this.config.okx.simulatedTrading ? 'okx-demo' : 'okx-live',
        mode,
        status: Number(totalEq) > 0 ? 'active_with_balance' : 'valid_credentials',
        nativeSymbol: 'USD',
        nativeBalance: totalEq,
        usdEstimate: Number(totalEq),
        tokenSummary,
        permissions: ['READ_BALANCE_CONFIRMED'],
        highRiskPermissions: [],
        metadata: {
          simulatedTrading: this.config.okx.simulatedTrading || mode === 'testnet',
          readOnlyCheck: true
        },
        checkedAt,
        latencyMs: Date.now() - started
      };
    } catch (err) {
      return {
        target: 'okx',
        network: this.config.okx.simulatedTrading ? 'okx-demo' : 'okx-live',
        mode,
        status: 'error',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'OKX API error'
      };
    }
  }
}
