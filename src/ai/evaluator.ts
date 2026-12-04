import type { BenchmarkMetrics, ConfusionMetrics, PersistedFinding } from '../schemas/types.js';

function computeConfusion(
  tp: number,
  fp: number,
  tn: number,
  fn: number
): ConfusionMetrics {
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;

  return {
    tp,
    fp,
    tn,
    fn,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    fpr: Number(fpr.toFixed(4))
  };
}

/**
 * Evaluate Regex Baseline vs. AI Semantic Classification on labeled benchmark samples.
 */
export function evaluateBenchmark(
  totalDocuments: number,
  findings: PersistedFinding[]
): BenchmarkMetrics | undefined {
  const labeled = findings.filter((f) => f.expectedLabel !== undefined);
  if (labeled.length === 0) return undefined;

  // Baseline: regex flagged every candidate as positive
  let regTp = 0;
  let regFp = 0;
  for (const item of labeled) {
    if (item.expectedLabel === 'true_positive') regTp++;
    else regFp++;
  }

  // AI Semantic: treats verdict === 'true_positive' as positive
  let aiTp = 0;
  let aiFp = 0;
  let aiTn = 0;
  let aiFn = 0;
  for (const item of labeled) {
    const predictedPositive = item.ai.verdict === 'true_positive';
    const actualPositive = item.expectedLabel === 'true_positive';
    if (predictedPositive && actualPositive) aiTp++;
    else if (predictedPositive && !actualPositive) aiFp++;
    else if (!predictedPositive && !actualPositive) aiTn++;
    else aiFn++;
  }

  const regexBaseline = computeConfusion(regTp, regFp, 0, 0);
  const aiSemantic = computeConfusion(aiTp, aiFp, aiTn, aiFn);
  const falsePositiveReductionPct =
    regFp > 0 ? Number((((regFp - aiFp) / regFp) * 100).toFixed(2)) : 0;

  return {
    totalDocuments,
    totalCandidates: findings.length,
    labeledSamples: labeled.length,
    regexBaseline,
    aiSemantic,
    falsePositiveReductionPct
  };
}
