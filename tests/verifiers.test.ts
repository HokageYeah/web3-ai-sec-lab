import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { evmAddressToTronBase58 } from '../src/utils/base58.js';
import { deriveTronAddress, TronChainVerifier } from '../chains/tron/index.js';
import { deriveEvmAddress, EvmChainVerifier } from '../chains/evm/index.js';
import { BinanceExchangeVerifier, signBinanceQuery } from '../exchanges/binance/index.js';
import { OkxExchangeVerifier, signOkxRequest } from '../exchanges/okx/index.js';
import type { RawSecretCandidate } from '../src/schemas/types.js';

describe('chain & exchange read-only verifiers', () => {
  const config = loadConfig({ VERIFICATION_MODE: 'mock' });

  it('converts EVM 20-byte address to valid TRON Base58Check T-address', () => {
    const tronAddr = evmAddressToTronBase58('0x0000000000000000000000000000000000000000');
    expect(tronAddr).toBe('T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb');
  });

  it('derives deterministic TRON and EVM addresses from BIP-39 mnemonic', async () => {
    const candidate: RawSecretCandidate = {
      sourceType: 'benchmark-lab',
      location: 'test',
      filePath: 'deploy/.env.production',
      lineNumber: 1,
      ruleName: 'regex_bip39_mnemonic',
      secretType: 'bip39_mnemonic',
      rawSecret: 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above',
      contextSnippet: 'DEPLOYER_MNEMONIC="..."',
      expectedLabel: 'true_positive'
    };

    const tronDerived = deriveTronAddress(candidate);
    const evmDerived = deriveEvmAddress(candidate);
    expect(tronDerived.address.startsWith('T')).toBe(true);
    expect(tronDerived.address.length).toBe(34);
    expect(evmDerived.address.startsWith('0x')).toBe(true);
    expect(evmDerived.address.length).toBe(42);

    const tronRes = await new TronChainVerifier(config).verify(candidate, 'mock');
    const evmRes = await new EvmChainVerifier(config).verify(candidate, 'mock');
    expect(tronRes.status).toBe('active_with_balance');
    expect(evmRes.status).toBe('active_with_balance');
  });

  it('signs Binance & OKX read-only requests deterministically and audits mock permissions', async () => {
    const binanceSig = signBinanceQuery(
      'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559',
      'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j'
    );
    expect(binanceSig).toBe('c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71');

    const okxSig = signOkxRequest('2026-12-03T00:00:00.000Z', 'GET', '/api/v5/account/balance', 'secret');
    expect(okxSig.length).toBeGreaterThan(20);

    const bnVerifier = new BinanceExchangeVerifier(config);
    const bnRes = await bnVerifier.verify(
      {
        sourceType: 'benchmark-lab',
        location: 'test',
        filePath: 'trading-bot/binance.prod.env',
        lineNumber: 1,
        ruleName: 'regex_binance_api_pair',
        secretType: 'binance_api_pair',
        rawSecret: 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A',
        secondarySecret: 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j',
        contextSnippet: 'ENABLE_WITHDRAW_REBALANCE=true',
        expectedLabel: 'true_positive'
      },
      'mock'
    );
    expect(bnRes.status).toBe('valid_credentials');
    expect(bnRes.highRiskPermissions).toContain('ENABLE_WITHDRAWALS');

    const okxVerifier = new OkxExchangeVerifier(config);
    const okxRes = await okxVerifier.verify(
      {
        sourceType: 'benchmark-lab',
        location: 'test',
        filePath: 'scripts/mm-okx/credentials.env',
        lineNumber: 1,
        ruleName: 'regex_okx_api_pair',
        secretType: 'okx_api_pair',
        rawSecret: '7f2c9a14-8b6e-4d3a-9c51-3e8a7f6d2b19',
        secondarySecret: '9A4E7B2C1F8D5E3A6C9B0D4F2E8A7C1B',
        passphrase: 'DeskProd!2026#91',
        contextSnippet: 'OKX_API_KEY=...',
        expectedLabel: 'true_positive'
      },
      'mock'
    );
    expect(okxRes.status).toBe('valid_credentials');
    expect(okxRes.permissions).toContain('TRADE');
  });
});
