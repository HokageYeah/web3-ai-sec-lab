import type { EntropyMetrics, SecretType } from '../schemas/types.js';

/**
 * Well-known public developer/testbook mnemonics & keys (Hardhat, Foundry, Ganache, docs).
 * Used to detect non-production test fixtures and reduce false positives.
 */
export const KNOWN_PUBLIC_TEST_SECRETS = new Set<string>([
  'test test test test test test test test test test test junk',
  'candy maple cake sugar pudding cream honey rich smooth crumble sweet treat',
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
  'ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318',
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
]);

const PLACEHOLDER_RE =
  /(your[_-]?api|replace[_-]?me|example|sample|dummy|placeholder|changeme|xxxxxx|00000000|11111111|ffffffff|deadbeef)/i;

export function calculateShannonEntropy(input: string): number {
  if (!input.length) return 0;
  const counts = new Map<string, number>();
  for (const ch of input) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }

  let entropy = 0;
  const len = input.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(4));
}

export function detectCharsetClass(
  value: string,
  type: SecretType
): EntropyMetrics['charsetClass'] {
  if (type === 'bip39_mnemonic') return 'mnemonic';
  const cleaned = value.startsWith('0x') ? value.slice(2) : value;
  if (/^[0-9a-fA-F]+$/.test(cleaned)) return 'hex';
  if (/^[0-9a-zA-Z_-]+$/.test(cleaned)) return 'alphanumeric';
  return 'mixed';
}

export function analyzeEntropy(raw: string, type: SecretType): EntropyMetrics {
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase().replace(/^0x/, '');
  const charsetClass = detectCharsetClass(trimmed, type);
  const shannonEntropy = calculateShannonEntropy(
    charsetClass === 'hex' ? normalized : trimmed
  );

  const maxBitsPerChar =
    charsetClass === 'hex'
      ? 4
      : charsetClass === 'mnemonic'
        ? 4.7
        : charsetClass === 'alphanumeric'
          ? 5.95
          : 6.5;

  const normalizedEntropy = Number(Math.min(1, shannonEntropy / maxBitsPerChar).toFixed(4));
  const uniqueChars = new Set(trimmed).size;

  let isWeakPattern = false;
  let weakReason: string | undefined;

  if (KNOWN_PUBLIC_TEST_SECRETS.has(normalized)) {
    isWeakPattern = true;
    weakReason = 'Matches well-known public Hardhat/Foundry/documentation test key or mnemonic';
  } else if (PLACEHOLDER_RE.test(trimmed)) {
    isWeakPattern = true;
    weakReason = 'Contains placeholder/example or repeated-byte pattern';
  } else if (charsetClass === 'hex' && shannonEntropy < 3.0) {
    isWeakPattern = true;
    weakReason = `Low hexadecimal Shannon entropy (${shannonEntropy} bits/char < 3.0)`;
  } else if (charsetClass === 'mnemonic') {
    const words = normalized.split(/\s+/).filter(Boolean);
    const uniqueWords = new Set(words).size;
    if (uniqueWords <= Math.floor(words.length * 0.5)) {
      isWeakPattern = true;
      weakReason = `Highly repetitive mnemonic words (${uniqueWords}/${words.length} unique)`;
    }
  } else if (shannonEntropy < 3.2) {
    isWeakPattern = true;
    weakReason = `Low API credential Shannon entropy (${shannonEntropy} bits/char < 3.2)`;
  }

  return {
    shannonEntropy,
    normalizedEntropy,
    length: trimmed.length,
    uniqueChars,
    charsetClass,
    isWeakPattern,
    weakReason
  };
}
