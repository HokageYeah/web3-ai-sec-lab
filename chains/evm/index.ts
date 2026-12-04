import crypto from 'node:crypto';
import { formatEther, HDNodeWallet, JsonRpcProvider, Wallet } from 'ethers';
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

const EVM_DERIVATION_PATH = "m/44'/60'/0'/0/0";

export function deriveEvmAddress(candidate: RawSecretCandidate): {
  address: string;
  derivationPath: string;
} {
  if (candidate.secretType === 'bip39_mnemonic') {
    const node = HDNodeWallet.fromPhrase(candidate.rawSecret.trim(), undefined, EVM_DERIVATION_PATH);
    return { address: node.address, derivationPath: EVM_DERIVATION_PATH };
  }

  const normalized = candidate.rawSecret.trim().startsWith('0x')
    ? candidate.rawSecret.trim()
    : `0x${candidate.rawSecret.trim()}`;
  const wallet = new Wallet(normalized);
  return { address: wallet.address, derivationPath: 'raw-private-key' };
}

export class EvmChainVerifier implements VerifierPlugin {
  readonly manifest: ModuleManifest = manifestJson as ModuleManifest;

  constructor(private readonly config: AppConfig) {}

  supports(secretType: SecretType): boolean {
    return secretType === 'bip39_mnemonic' || secretType === 'evm_private_key';
  }

  async verify(
    candidate: RawSecretCandidate,
    mode: VerificationMode
  ): Promise<VerificationResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();

    let derived: { address: string; derivationPath: string };
    try {
      derived = deriveEvmAddress(candidate);
    } catch (err) {
      return {
        target: 'evm',
        network: this.config.evm.network,
        mode,
        status: 'invalid',
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'Invalid EVM key material'
      };
    }

    if (mode === 'mock') {
      const hashByte = crypto.createHash('sha256').update(derived.address).digest()[0];
      const active = candidate.expectedLabel !== 'false_positive';
      const eth = active ? ((hashByte % 18) / 10 + 0.142).toFixed(4) : '0.0000';
      const usdc = active ? ((hashByte % 900) + 45).toFixed(2) : '0.00';

      return {
        target: 'evm',
        network: `${this.config.evm.network}-mock`,
        mode: 'mock',
        status: active ? 'active_with_balance' : 'active_zero_balance',
        derivedAddress: derived.address,
        derivationPath: derived.derivationPath,
        nativeSymbol: 'ETH',
        nativeBalance: eth,
        usdEstimate: active ? Number((Number(eth) * 2650 + Number(usdc)).toFixed(2)) : 0,
        tokenSummary: active ? [{ symbol: 'USDC', balance: usdc }] : [],
        txCount: active ? (hashByte % 35) + 3 : 0,
        metadata: { simulated: true },
        checkedAt,
        latencyMs: Date.now() - started
      };
    }

    try {
      const provider = new JsonRpcProvider(this.config.evm.rpcUrl);
      const [balanceWei, txCount] = await Promise.all([
        provider.getBalance(derived.address),
        provider.getTransactionCount(derived.address)
      ]);

      const balanceEth = Number(formatEther(balanceWei)).toFixed(6);
      const hasBalance = balanceWei > 0n;

      return {
        target: 'evm',
        network: this.config.evm.network,
        mode,
        status: hasBalance ? 'active_with_balance' : 'active_zero_balance',
        derivedAddress: derived.address,
        derivationPath: derived.derivationPath,
        nativeSymbol: this.config.evm.network.toLowerCase().includes('bsc') ? 'BNB' : 'ETH',
        nativeBalance: balanceEth,
        txCount,
        metadata: { rpcUrl: this.config.evm.rpcUrl, readOnly: true },
        checkedAt,
        latencyMs: Date.now() - started
      };
    } catch (err) {
      return {
        target: 'evm',
        network: this.config.evm.network,
        mode,
        status: 'error',
        derivedAddress: derived.address,
        derivationPath: derived.derivationPath,
        checkedAt,
        latencyMs: Date.now() - started,
        errorMessage: err instanceof Error ? err.message : 'EVM RPC error'
      };
    }
  }
}
