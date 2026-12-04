import type { AppConfig } from '../config/env.js';
import type { ModuleManifest, SecretType, VerifierPlugin } from '../schemas/types.js';
import { GitHubAndLabScanner } from '../../scanners/github-scanner/index.js';
import { EvmChainVerifier } from '../../chains/evm/index.js';
import { TronChainVerifier } from '../../chains/tron/index.js';
import { BinanceExchangeVerifier } from '../../exchanges/binance/index.js';
import { OkxExchangeVerifier } from '../../exchanges/okx/index.js';

export class ModuleRegistry {
  readonly scanner: GitHubAndLabScanner;
  readonly tronChain: TronChainVerifier;
  readonly verifiers: VerifierPlugin[];

  constructor(config: AppConfig) {
    this.scanner = new GitHubAndLabScanner(config);
    this.tronChain = new TronChainVerifier(config);

    const evmVerifier = new EvmChainVerifier(config);
    const binanceVerifier = new BinanceExchangeVerifier(config);
    const okxVerifier = new OkxExchangeVerifier(config);

    this.verifiers = [this.tronChain, evmVerifier, binanceVerifier, okxVerifier];
  }

  getManifests(): ModuleManifest[] {
    return [this.scanner.manifest, ...this.verifiers.map((v) => v.manifest)];
  }

  getVerifiersFor(secretType: SecretType): VerifierPlugin[] {
    return this.verifiers.filter((v) => v.supports(secretType));
  }
}
