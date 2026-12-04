import type { AppConfig } from '../config/env.js';
import {
  AiClassificationSchema,
  type AiClassification,
  type EntropyMetrics,
  type RedactedSecret,
  type RiskLevel,
  type Verdict
} from '../schemas/types.js';

export interface ClassificationInput {
  filePath: string;
  lineNumber: number;
  ruleName: string;
  redacted: RedactedSecret;
  redactedContext: string;
  entropy: EntropyMetrics;
}

const SYSTEM_PROMPT = `You are a Principal Web3 Security Researcher triaging candidate secret leaks.
You will ONLY receive redacted secret fingerprints, masked previews, file paths, entropy metrics, and redacted surrounding code context (never raw secrets).
Your job is to accurately separate REAL credential leaks (true_positive) from developer false positives (false_positive) such as:
- Hardhat / Foundry / Anvil / Ganache default mnemonics or private keys
- Official BIP-39 specification test vectors
- Documentation / README / .env.example placeholder credentials
- Non-secret 32-byte hashes (ERC-20 event topics, keccak256 hashes, commit SHAs, Merkle roots)
- Unit test fixtures (test/, *.t.sol, *.spec.ts)

Respond strictly as a JSON object with keys:
- "verdict": "true_positive" | "false_positive" | "uncertain"
- "confidence": number between 0 and 1
- "riskLevel": "critical" | "high" | "medium" | "low" | "info"
- "reasoning": concise 1-2 sentence technical justification.`;

export class SemanticClassifier {
  constructor(private readonly config: AppConfig) {}

  get isCloudEnabled(): boolean {
    return this.config.ai.enabled;
  }

  async classify(input: ClassificationInput, allowCloud = true): Promise<AiClassification> {
    if (allowCloud && this.config.ai.enabled) {
      try {
        return await this.classifyWithCloudLlm(input);
      } catch (err) {
        const fallback = this.classifyWithHeuristics(input);
        return {
          ...fallback,
          reasoning: `${fallback.reasoning} (Cloud LLM fallback: ${
            err instanceof Error ? err.message : 'unknown error'
          })`
        };
      }
    }
    return this.classifyWithHeuristics(input);
  }

  private async classifyWithCloudLlm(input: ClassificationInput): Promise<AiClassification> {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.ai.timeoutMs);

    try {
      const userPrompt = JSON.stringify(
        {
          filePath: input.filePath,
          lineNumber: input.lineNumber,
          ruleName: input.ruleName,
          secretType: input.redacted.secretType,
          maskedPreview: input.redacted.maskedPreview,
          entropy: input.entropy,
          redactedContext: input.redactedContext
        },
        null,
        2
      );

      const res = await fetch(`${this.config.ai.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.ai.apiKey}`
        },
        body: JSON.stringify({
          model: this.config.ai.model,
          temperature: this.config.ai.temperature,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt }
          ]
        }),
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${this.config.ai.baseUrl}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('Empty completion content from AI provider');
      }

      const jsonText = content.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = AiClassificationSchema.parse(JSON.parse(jsonText));

      return {
        verdict: parsed.verdict,
        confidence: Number(parsed.confidence.toFixed(3)),
        riskLevel: parsed.riskLevel,
        reasoning: parsed.reasoning,
        provider: 'openai-compatible',
        model: this.config.ai.model,
        latencyMs: Date.now() - started,
        usedFallback: false
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Deterministic semantic heuristic classifier used when AI_API_KEY is unset
   * or during offline/CI benchmark evaluation.
   */
  classifyWithHeuristics(input: ClassificationInput): AiClassification {
    const started = Date.now();
    const pathLower = input.filePath.toLowerCase();
    const ctxLower = input.redactedContext.toLowerCase();

    const fpSignals: string[] = [];
    const tpSignals: string[] = [];

    if (input.entropy.isWeakPattern) {
      fpSignals.push(input.entropy.weakReason ?? 'Weak/known public pattern');
    }

    if (
      /(^|\/)(docs?|readme|examples?|samples?|fixtures?|tests?|__tests__|mocks?)(\/|\.)/.test(
        pathLower
      ) ||
      /\.example$|\.sample$|\.t\.sol$|\.spec\.|\.test\.|hardhat\.config/.test(pathLower)
    ) {
      fpSignals.push(`Non-production/documentation file path (${input.filePath})`);
    }

    if (
      /(topic[_-]?hash|event[_-]?topic|keccak|sha256|merkle|commit[_-]?sha|block[_-]?hash|not a private key)/.test(
        ctxLower
      )
    ) {
      fpSignals.push('Context indicates a public hash/event topic rather than a secret key');
    }

    if (/(placeholder|example|replace[_-]?me|for educational|anvil account|unit test)/.test(ctxLower)) {
      fpSignals.push('Surrounding comments/markers explicitly indicate test or example data');
    }

    if (
      /(\.env\.prod|\.env\.production|prod|settlement|treasury|relayer|trading-bot|credentials|backup|recovery)/.test(
        pathLower
      )
    ) {
      tpSignals.push(`High-sensitivity operational path (${input.filePath})`);
    }

    if (
      /(mainnet|production|arbitrage|rebalance|withdraw|hot wallet|market making|treasury-ops)/.test(
        ctxLower
      )
    ) {
      tpSignals.push('Context references live deployment, treasury, or trading operations');
    }

    if (!input.entropy.isWeakPattern && input.entropy.normalizedEntropy >= 0.72) {
      tpSignals.push(`High normalized entropy (${input.entropy.normalizedEntropy})`);
    }

    let verdict: Verdict = 'uncertain';
    let confidence = 0.6;
    let riskLevel: RiskLevel = 'medium';
    let reasoning = '';

    if (fpSignals.length > 0 && tpSignals.length <= 1) {
      verdict = 'false_positive';
      confidence = Math.min(0.98, 0.78 + fpSignals.length * 0.08);
      riskLevel = 'info';
      reasoning = `Filtered as false positive: ${fpSignals.join('; ')}.`;
    } else if (tpSignals.length >= 2 && fpSignals.length === 0) {
      verdict = 'true_positive';
      confidence = Math.min(0.97, 0.8 + tpSignals.length * 0.05);
      riskLevel =
        input.redacted.secretType === 'bip39_mnemonic' ||
        input.redacted.secretType === 'binance_api_pair' ||
        input.redacted.secretType === 'okx_api_pair'
          ? 'critical'
          : 'high';
      reasoning = `Classified as likely real credential exposure: ${tpSignals.join('; ')}.`;
    } else if (fpSignals.length === 0 && !input.entropy.isWeakPattern) {
      verdict = 'true_positive';
      confidence = 0.74;
      riskLevel = 'high';
      reasoning = 'High-entropy credential pattern with no test/documentation indicators.';
    } else {
      verdict = 'uncertain';
      confidence = 0.55;
      riskLevel = 'medium';
      reasoning = `Mixed signals require human review. TP=[${tpSignals.join('; ')}], FP=[${fpSignals.join('; ')}].`;
    }

    return {
      verdict,
      confidence: Number(confidence.toFixed(3)),
      riskLevel,
      reasoning,
      provider: 'local-heuristic',
      model: 'semantic-rules-v1',
      latencyMs: Date.now() - started,
      usedFallback: true
    };
  }
}
