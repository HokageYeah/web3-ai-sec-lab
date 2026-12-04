import crypto from 'node:crypto';
import type { RedactedSecret, SecretType } from '../schemas/types.js';

/**
 * Deterministic SHA-256 fingerprint for deduplication & audit correlation
 * without storing plaintext credentials.
 */
export function sha256Fingerprint(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim(), 'utf8').digest('hex');
}

/**
 * Heavily mask sensitive values before persistence, logging, or UI rendering.
 */
export function maskSecret(raw: string, type: SecretType): string {
  const trimmed = raw.trim();
  if (!trimmed) return '[EMPTY]';

  if (type === 'bip39_mnemonic') {
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length <= 2) return '*** [mnemonic] ***';
    return `${words[0]} ... [${words.length} words redacted] ... ${words[words.length - 1]}`;
  }

  if (trimmed.length <= 10) {
    return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }

  const prefix = trimmed.startsWith('0x') ? trimmed.slice(0, 6) : trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

/**
 * Strip all raw candidate secrets from surrounding context lines before storage.
 */
export function redactContextSnippet(snippet: string, rawSecrets: Array<string | undefined>): string {
  let sanitized = snippet;
  for (const secret of rawSecrets) {
    if (!secret) continue;
    const trimmed = secret.trim();
    if (trimmed.length < 6) continue;
    const shortFp = sha256Fingerprint(trimmed).slice(0, 8);
    sanitized = sanitized.split(trimmed).join(`[REDACTED:${shortFp}]`);
  }
  return sanitized;
}

export function buildRedactedSecret(
  rawSecret: string,
  secretType: SecretType,
  secondarySecret?: string
): RedactedSecret {
  const redacted: RedactedSecret = {
    fingerprint: sha256Fingerprint(rawSecret),
    maskedPreview: maskSecret(rawSecret, secretType),
    secretType
  };

  if (secondarySecret && secondarySecret.trim().length > 0) {
    redacted.secondaryFingerprint = sha256Fingerprint(secondarySecret);
    redacted.secondaryMaskedPreview = maskSecret(secondarySecret, secretType);
  }

  return redacted;
}
