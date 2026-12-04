import crypto from 'node:crypto';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

/**
 * Pure deterministic Base58 encoder (zero external dependency).
 */
export function base58Encode(buffer: Uint8Array): string {
  if (buffer.length === 0) return '';

  const digits = [0];
  for (let i = 0; i < buffer.length; i++) {
    let carry = buffer[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }

  let leadingZeros = '';
  for (let i = 0; i < buffer.length && buffer[i] === 0; i++) {
    leadingZeros += '1';
  }

  let encoded = leadingZeros;
  for (let i = digits.length - 1; i >= 0; i--) {
    encoded += BASE58_ALPHABET[digits[i]];
  }
  return encoded;
}

/**
 * Base58Check encoding with double SHA-256 4-byte checksum (TRON / Bitcoin standard).
 */
export function base58CheckEncode(payload: Buffer): string {
  const hash1 = crypto.createHash('sha256').update(payload).digest();
  const hash2 = crypto.createHash('sha256').update(hash1).digest();
  const checksum = hash2.subarray(0, 4);
  return base58Encode(Buffer.concat([payload, checksum]));
}

/**
 * Convert a 20-byte EVM hex address (`0x...` or 40 hex chars) into a TRON Base58Check (`T...`) address.
 * Identical to `TronWeb.address.fromHex('41' + address.substring(2))`.
 */
export function evmAddressToTronBase58(evmAddress: string): string {
  const clean = evmAddress.replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(clean)) {
    throw new Error(`Invalid 20-byte hex address for TRON conversion: ${evmAddress}`);
  }
  const payload = Buffer.from(`41${clean}`, 'hex');
  return base58CheckEncode(payload);
}
