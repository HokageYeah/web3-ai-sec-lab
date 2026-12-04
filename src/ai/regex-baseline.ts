import { Mnemonic } from 'ethers';
import type { RawSecretCandidate, ScannedDocument, SecretType } from '../schemas/types.js';

function extractContext(lines: string[], lineIndex: number, radius = 2): string {
  const start = Math.max(0, lineIndex - radius);
  const end = Math.min(lines.length - 1, lineIndex + radius);
  return lines
    .slice(start, end + 1)
    .map((line, idx) => `${start + idx + 1}: ${line}`)
    .join('\n');
}

function getLineNumber(content: string, charIndex: number): number {
  return content.slice(0, charIndex).split('\n').length;
}

/**
 * Traditional regex + format baseline extractor.
 * Intentionally high-recall so academic benchmarks can measure how much noise
 * the AI semantic layer removes compared to rule-only secret scanning.
 */
export function extractCandidatesWithRegex(docs: ScannedDocument[]): RawSecretCandidate[] {
  const candidates: RawSecretCandidate[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (candidate: RawSecretCandidate): void => {
    const dedupeKey = `${candidate.filePath}:${candidate.lineNumber}:${candidate.secretType}:${candidate.rawSecret.slice(0, 12)}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    candidates.push(candidate);
  };

  for (const doc of docs) {
    const lines = doc.content.split('\n');

    // 1. Binance API Key + Secret pair
    const binanceKeyMatch = doc.content.match(
      /BINANCE[_-]?API[_-]?KEY\s*[:=]\s*['"`]?([A-Za-z0-9_-]{24,96})['"`]?/i
    );
    const binanceSecretMatch = doc.content.match(
      /BINANCE[_-]?(?:API[_-]?)?SECRET(?:[_-]?KEY)?\s*[:=]\s*['"`]?([A-Za-z0-9_-]{24,96})['"`]?/i
    );
    if (binanceKeyMatch && binanceSecretMatch) {
      const idx = binanceKeyMatch.index ?? 0;
      const lineNumber = getLineNumber(doc.content, idx);
      pushUnique({
        sourceType: doc.sourceType,
        location: doc.location,
        filePath: doc.filePath,
        lineNumber,
        ruleName: 'regex_binance_api_pair',
        secretType: 'binance_api_pair',
        rawSecret: binanceKeyMatch[1],
        secondarySecret: binanceSecretMatch[1],
        contextSnippet: extractContext(lines, lineNumber - 1, 3),
        sampleId: doc.sampleId,
        expectedLabel: doc.expectedLabel,
        sampleCategory: doc.sampleCategory
      });
    }

    // 2. OKX API Key + Secret (+ optional Passphrase)
    const okxKeyMatch = doc.content.match(
      /OKX[_-]?API[_-]?KEY\s*[:=]\s*['"`]?([A-Za-z0-9-]{20,64})['"`]?/i
    );
    const okxSecretMatch = doc.content.match(
      /OKX[_-]?(?:API[_-]?)?SECRET(?:[_-]?KEY)?\s*[:=]\s*['"`]?([A-Za-z0-9_-]{20,96})['"`]?/i
    );
    const okxPassMatch = doc.content.match(
      /OKX[_-]?PASSPHRASE\s*[:=]\s*['"`]?([^\s'"`]{3,64})['"`]?/i
    );
    if (okxKeyMatch && okxSecretMatch) {
      const idx = okxKeyMatch.index ?? 0;
      const lineNumber = getLineNumber(doc.content, idx);
      pushUnique({
        sourceType: doc.sourceType,
        location: doc.location,
        filePath: doc.filePath,
        lineNumber,
        ruleName: 'regex_okx_api_pair',
        secretType: 'okx_api_pair',
        rawSecret: okxKeyMatch[1],
        secondarySecret: okxSecretMatch[1],
        passphrase: okxPassMatch?.[1],
        contextSnippet: extractContext(lines, lineNumber - 1, 3),
        sampleId: doc.sampleId,
        expectedLabel: doc.expectedLabel,
        sampleCategory: doc.sampleCategory
      });
    }

    // 3. BIP-39 12-word / 24-word mnemonic phrases
    const mnemonicRe = /\b([a-z]{3,10}(?:\s+[a-z]{3,10}){11}(?:(?:\s+[a-z]{3,10}){12})?)\b/g;
    for (const match of doc.content.matchAll(mnemonicRe)) {
      const phrase = match[1].trim().replace(/\s+/g, ' ');
      if (!Mnemonic.isValidMnemonic(phrase)) continue;
      const idx = match.index ?? 0;
      const lineNumber = getLineNumber(doc.content, idx);
      pushUnique({
        sourceType: doc.sourceType,
        location: doc.location,
        filePath: doc.filePath,
        lineNumber,
        ruleName: 'regex_bip39_mnemonic',
        secretType: 'bip39_mnemonic',
        rawSecret: phrase,
        contextSnippet: extractContext(lines, lineNumber - 1, 2),
        sampleId: doc.sampleId,
        expectedLabel: doc.expectedLabel,
        sampleCategory: doc.sampleCategory
      });
    }

    // 4. 64-hex private key / hash literals (TRON / EVM / generic hex)
    const hexRe = /(?:0x)?([0-9a-fA-F]{64})\b/g;
    for (const match of doc.content.matchAll(hexRe)) {
      const fullLiteral = match[0];
      const idx = match.index ?? 0;
      const lineNumber = getLineNumber(doc.content, idx);
      const context = extractContext(lines, lineNumber - 1, 2);

      // Skip if this 64-hex string was already captured as a Binance/OKX API key
      if (
        binanceKeyMatch?.[1] === fullLiteral ||
        binanceSecretMatch?.[1] === fullLiteral ||
        okxKeyMatch?.[1] === fullLiteral ||
        okxSecretMatch?.[1] === fullLiteral
      ) {
        continue;
      }

      const lowerCtx = `${doc.filePath}\n${context}`.toLowerCase();
      let secretType: SecretType = 'generic_hex_secret';
      let ruleName = 'regex_generic_64hex';

      if (/\b(tron|trx|trongrid|tronweb)\b/.test(lowerCtx)) {
        secretType = 'tron_private_key';
        ruleName = 'regex_tron_private_key';
      } else if (fullLiteral.startsWith('0x') || /\b(eth|evm|wallet|signer|private_key|privatekey|relayer)\b/.test(lowerCtx)) {
        secretType = 'evm_private_key';
        ruleName = 'regex_evm_private_key';
      }

      pushUnique({
        sourceType: doc.sourceType,
        location: doc.location,
        filePath: doc.filePath,
        lineNumber,
        ruleName,
        secretType,
        rawSecret: fullLiteral,
        contextSnippet: context,
        sampleId: doc.sampleId,
        expectedLabel: doc.expectedLabel,
        sampleCategory: doc.sampleCategory
      });
    }
  }

  return candidates;
}
