import { describe, expect, it } from 'vitest';
import { analyzeEntropy, calculateShannonEntropy } from '../src/utils/entropy.js';
import { buildRedactedSecret, maskSecret, redactContextSnippet, sha256Fingerprint } from '../src/utils/redact.js';

describe('redaction & entropy utilities', () => {
  it('deterministically fingerprints and masks secrets without exposing plaintext', () => {
    const fakeKey = '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6';
    const redacted = buildRedactedSecret(fakeKey, 'evm_private_key');

    expect(redacted.fingerprint).toBe(sha256Fingerprint(fakeKey));
    expect(redacted.fingerprint).toHaveLength(64);
    expect(redacted.maskedPreview).toBe('0x7c85••••••••07a6');
    expect(redacted.maskedPreview).not.toContain('294e51e6');
  });

  it('redacts mnemonic phrases and strips raw secrets from surrounding context', () => {
    const phrase = 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above';
    const masked = maskSecret(phrase, 'bip39_mnemonic');
    expect(masked).toContain('letter');
    expect(masked).toContain('12 words redacted');
    expect(masked).not.toContain('sausage');
    expect(masked).not.toContain('doctor');

    const snippet = `DEPLOYER_MNEMONIC="${phrase}"`;
    const sanitized = redactContextSnippet(snippet, [phrase]);
    expect(sanitized).not.toContain(phrase);
    expect(sanitized).toMatch(/\[REDACTED:[0-9a-f]{8}\]/);
  });

  it('flags known Hardhat/Foundry test fixtures and low-entropy placeholders', () => {
    const anvilKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
    const anvilMetrics = analyzeEntropy(anvilKey, 'evm_private_key');
    expect(anvilMetrics.isWeakPattern).toBe(true);

    const placeholder = analyzeEntropy('your_binance_api_key_placeholder_example', 'binance_api_pair');
    expect(placeholder.isWeakPattern).toBe(true);

    const strongHex = analyzeEntropy(
      '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      'tron_private_key'
    );
    expect(strongHex.isWeakPattern).toBe(false);
    expect(calculateShannonEntropy('aaaaaaaaaaaaaaaa')).toBe(0);
  });
});
