import crypto from 'node:crypto';
import { HDNodeWallet, Wallet } from 'ethers';
import type { AppConfig } from '../../src/config/env.js';
import type {
  LegacyTronServiceStatus,
  ModuleManifest,
  RawSecretCandidate,
  SecretType,
  VerificationMode,
  VerificationResult,
  VerifierPlugin
} from '../../src/schemas/types.js';
import { evmAddressToTronBase58 } from '../../src/utils/base58.js';
import manifestJson from './module.manifest.json' with { type: 'json' };

const TRON_DERIVATION_PATH = "m/44'/195'/0'/0/0";

export function deriveTronAddress(candidate: RawSecretCandidate): {
  address: string;
  derivationPath?: string;
} {
  if (candidate.secretType === 'bip39_mnemonic') {
    const node = HDNodeWallet.fromPhrase(candidate.rawSecret.trim(), undefined, TRON_DERIVATION_PATH);
    return {
      address: evmAddressToTronBase58(node.address),
      derivationPath: TRON_DERIVATION_PATH
    };
  }

  const normalizedHex = candidate.rawSecret.trim().replace(/^0x/i, '');
  const wallet = new Wallet(`0x${normalizedHex}`);
  return {
    address: evmAddressToTronBase58(wallet.address),
    derivationPath: 'raw-private-key'
  };
}

/**
 * Standard TRON Chain Read-Only Verifier (`chains/tron/`):
 * 1. Keeps the standalone external TRON subproject untouched under `chains/tron/standalone/`.
 * 2. Implements BIP-44 (`m/44'/195'/0'/0/0`) derivation & read-only TronGrid balance lookup.
 * 3. Optionally aggregates runtime stats from a standalone `chains/tron/standalone/` server via HTTP.
 */
export class TronChainVerifier implements VerifierPlugin {
  readonly manifest: ModuleManifest = manifestJson as ModuleManifest;

  constructor(private readonly config: AppConfig) {}

  supports(secretType: SecretType): boolean {
    return secretType === 'bip39_mnemonic' || secretType === 'tron_private_key';
  }

  async verify(
    candidate: RawSecretCandidate,
    mode: VerificationMode
  ): Promise<VerificationResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();

    let derived: { address: string; derivationPath?: string };
    try {
      derived = deriveTronAddress(candidate);
    } catch (err) {
      return {
        target: 'tron',
        network: this.config.tron.network,
        mode,
        status: 'invalid',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'Failed to derive TRON address'
      };
    }

    if (mode === 'mock') {
      return this.buildMockVerification(
        derived.address,
        derived.derivationPath,
        candidate,
        started,
        checkedAt
      );
    }

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'web3-ai-sec-lab/0.1.0'
      };
      if (this.config.tron.apiKey) {
        headers['TRON-PRO-API-KEY'] = this.config.tron.apiKey;
      }

      const url = `${this.config.tron.apiUrl}/v1/accounts/${derived.address}`;
      const res = await fetch(url, { headers });
      if (!res.ok) {
        return {
          target: 'tron',
          network: this.config.tron.network,
          mode,
          status: 'error',
          derivedAddress: derived.address,
          derivationPath: derived.derivationPath,
          checkedAt,
          latencyMs: Date.now() - started,
          errorMessage: `TronGrid API returned HTTP ${res.status}`
        };
      }

      const payload = (await res.json()) as {
        data?: Array<{
          balance?: number;
          trc20?: Array<Record<string, string>>;
          latest_opration_time?: number;
        }>;
      };

      const account = payload.data?.[0];
      const balanceSun = account?.balance ?? 0;
      const trxBalance = (balanceSun / 1_000_000).toFixed(6);
      const tokenSummary: Array<{ symbol: string; balance: string; contractAddress?: string }> = [];

      if (account?.trc20?.length) {
        for (const entry of account.trc20.slice(0, 5)) {
          for (const [contract, amount] of Object.entries(entry)) {
            const isUsdt = contract === 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
            tokenSummary.push({
              symbol: isUsdt ? 'USDT-TRC20' : `TRC20(${contract.slice(0, 6)}...)`,
              balance: isUsdt ? (Number(amount) / 1_000_000).toFixed(2) : amount,
              contractAddress: contract
            });
          }
        }
      }

      const hasBalance = balanceSun > 0 || tokenSummary.length > 0;

      return {
        target: 'tron',
        network: this.config.tron.network,
        mode,
        status: hasBalance ? 'active_with_balance' : 'active_zero_balance',
        derivedAddress: derived.address,
        derivationPath: derived.derivationPath,
        nativeSymbol: 'TRX',
        nativeBalance: trxBalance,
        tokenSummary,
        metadata: {
          accountActivated: Boolean(account),
          source: 'trongrid-v1-readonly'
        },
        checkedAt,
        latencyMs: Date.now() - started
      };
    } catch (err) {
      return {
        target: 'tron',
        network: this.config.tron.network,
        mode,
        status: 'error',
        derivedAddress: derived.address,
        derivationPath: derived.derivationPath,
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'TRON RPC error'
      };
    }
  }

  /**
   * Read-only HTTP poll of the standalone `chains/tron/standalone/` Express server (default :2999).
   * Only aggregates counters/metadata — never pulls plaintext private keys into the dashboard.
   */
  async getLegacyTronServiceStatus(): Promise<LegacyTronServiceStatus> {
    const checkedAt = new Date().toISOString();
    const url = this.config.tron.legacyServiceUrl;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);

    try {
      const statsRes = await fetch(`${url}/stats`, { signal: controller.signal });
      if (!statsRes.ok) {
        return {
          url,
          reachable: false,
          checkedAt,
          error: `HTTP ${statsRes.status}`
        };
      }
      const stats = (await statsRes.json()) as LegacyTronServiceStatus['stats'];

      let walletCount: number | undefined;
      try {
        const walletsRes = await fetch(`${url}/wallets`, { signal: controller.signal });
        if (walletsRes.ok) {
          const walletsData = (await walletsRes.json()) as { count?: number };
          walletCount = walletsData.count;
        }
      } catch {
        // Optional endpoint
      }

      return {
        url,
        reachable: true,
        stats,
        walletCount,
        checkedAt
      };
    } catch (err) {
      return {
        url,
        reachable: false,
        checkedAt,
        error: err instanceof Error ? err.message : 'Service unreachable'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private buildMockVerification(
    address: string,
    derivationPath: string | undefined,
    candidate: RawSecretCandidate,
    started: number,
    checkedAt: string
  ): VerificationResult {
    const hashByte = crypto.createHash('sha256').update(address).digest()[0];
    const isSimulatedActive = candidate.expectedLabel !== 'false_positive';
    const trx = isSimulatedActive ? ((hashByte % 420) + 18.45).toFixed(2) : '0.00';
    const usdt =
      isSimulatedActive && candidate.secretType === 'tron_private_key'
        ? ((hashByte % 1500) + 125.0).toFixed(2)
        : '0.00';

    return {
      target: 'tron',
      network: `${this.config.tron.network}-mock`,
      mode: 'mock',
      status: isSimulatedActive ? 'active_with_balance' : 'active_zero_balance',
      derivedAddress: address,
      derivationPath,
      nativeSymbol: 'TRX',
      nativeBalance: trx,
      usdEstimate: isSimulatedActive ? Number((Number(trx) * 0.24 + Number(usdt)).toFixed(2)) : 0,
      tokenSummary: Number(usdt) > 0 ? [{ symbol: 'USDT-TRC20', balance: usdt }] : [],
      metadata: {
        simulated: true,
        modulePath: 'chains/tron'
      },
      checkedAt,
      latencyMs: Date.now() - started
    };
  }
}
