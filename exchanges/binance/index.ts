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

export function signBinanceQuery(queryString: string, apiSecret: string): string {
  return crypto.createHmac('sha256', apiSecret).update(queryString).digest('hex');
}

export class BinanceExchangeVerifier implements VerifierPlugin {
  readonly manifest: ModuleManifest = manifestJson as ModuleManifest;

  constructor(private readonly config: AppConfig) {}

  supports(secretType: SecretType): boolean {
    return secretType === 'binance_api_pair';
  }

  async verify(
    candidate: RawSecretCandidate,
    mode: VerificationMode
  ): Promise<VerificationResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();

    if (!candidate.secondarySecret) {
      return {
        target: 'binance',
        network: 'binance-spot',
        mode,
        status: 'skipped',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: 'Missing paired BINANCE_API_SECRET'
      };
    }

    if (mode === 'mock') {
      const active = candidate.expectedLabel !== 'false_positive';
      if (!active) {
        return {
          target: 'binance',
          network: 'binance-testnet-mock',
          mode: 'mock',
          status: 'invalid',
          permissions: [],
          highRiskPermissions: [],
          metadata: { simulated: true, reason: 'Placeholder/non-live credentials' },
          checkedAt,
          latencyMs: Date.now() - started
        };
      }

      const mentionsWithdraw = /withdraw/i.test(candidate.contextSnippet);
      const permissions = ['READ_ONLY', 'SPOT_TRADING'];
      const highRiskPermissions = ['SPOT_TRADING'];
      if (mentionsWithdraw) {
        permissions.push('ENABLE_WITHDRAWALS');
        highRiskPermissions.push('ENABLE_WITHDRAWALS');
      }

      return {
        target: 'binance',
        network: 'binance-testnet-mock',
        mode: 'mock',
        status: 'valid_credentials',
        nativeSymbol: 'USDT',
        nativeBalance: '2480.50',
        usdEstimate: 3120.75,
        tokenSummary: [
          { symbol: 'USDT', balance: '2480.50' },
          { symbol: 'BNB', balance: '1.15' }
        ],
        permissions,
        highRiskPermissions,
        metadata: {
          simulated: true,
          ipRestrict: false,
          accountType: 'SPOT'
        },
        checkedAt,
        latencyMs: Date.now() - started
      };
    }

    try {
      const timestamp = Date.now();
      const query = `timestamp=${timestamp}&recvWindow=5000`;
      const signature = signBinanceQuery(query, candidate.secondarySecret.trim());
      const url = `${this.config.binance.baseUrl}/api/v3/account?${query}&signature=${signature}`;

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'X-MBX-APIKEY': candidate.rawSecret.trim(),
          'User-Agent': 'web3-ai-sec-lab/0.1.0'
        }
      });

      if (res.status === 401 || res.status === 403 || res.status === 400) {
        return {
          target: 'binance',
          network: this.config.binance.baseUrl.includes('testnet')
            ? 'binance-testnet'
            : 'binance-mainnet',
          mode,
          status: 'invalid',
          checkedAt,
          latencyMs: Date.now() - started,
          errorMessage: `Binance rejected credentials (HTTP ${res.status})`
        };
      }

      if (!res.ok) {
        return {
          target: 'binance',
          network: this.config.binance.baseUrl,
          mode,
          status: 'error',
          checkedAt,
          latencyMs: Date.now() - started,
          errorMessage: `Binance API HTTP ${res.status}`
        };
      }

      const account = (await res.json()) as {
        canTrade?: boolean;
        canWithdraw?: boolean;
        canDeposit?: boolean;
        accountType?: string;
        permissions?: string[];
        balances?: Array<{ asset: string; free: string; locked: string }>;
      };

      const nonZeroBalances = (account.balances ?? [])
        .map((b) => ({
          symbol: b.asset,
          total: Number(b.free) + Number(b.locked)
        }))
        .filter((b) => b.total > 0)
        .slice(0, 8)
        .map((b) => ({ symbol: b.symbol, balance: b.total.toFixed(6) }));

      const permissions: string[] = [...(account.permissions ?? [])];
      const highRiskPermissions: string[] = [];
      if (account.canTrade) {
        permissions.push('CAN_TRADE');
        highRiskPermissions.push('CAN_TRADE');
      }
      if (account.canWithdraw) {
        permissions.push('CAN_WITHDRAW');
        highRiskPermissions.push('CAN_WITHDRAW');
      }

      const usdtEntry = nonZeroBalances.find((b) => b.symbol === 'USDT');

      return {
        target: 'binance',
        network: this.config.binance.baseUrl.includes('testnet')
          ? 'binance-testnet'
          : 'binance-mainnet',
        mode,
        status: nonZeroBalances.length > 0 ? 'active_with_balance' : 'valid_credentials',
        nativeSymbol: usdtEntry ? 'USDT' : nonZeroBalances[0]?.symbol ?? 'USDT',
        nativeBalance: usdtEntry?.balance ?? nonZeroBalances[0]?.balance ?? '0',
        tokenSummary: nonZeroBalances,
        permissions: Array.from(new Set(permissions)),
        highRiskPermissions,
        metadata: {
          accountType: account.accountType ?? 'SPOT',
          canDeposit: Boolean(account.canDeposit),
          readOnlyCheck: true
        },
        checkedAt,
        latencyMs: Date.now() - started
      };
    } catch (err) {
      return {
        target: 'binance',
        network: this.config.binance.baseUrl,
        mode,
        status: 'error',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'Binance API error'
      };
    }
  }
}
