import { loadConfig } from '../config/env.js';
import { LabDatabase } from '../storage/db.js';
import { SecurityLabOrchestrator } from '../core/orchestrator.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const db = new LabDatabase(config.dbPath);
  const orchestrator = new SecurityLabOrchestrator(config, db);

  try {
    const { job, findings } = await orchestrator.runScan({
      sourceType: 'benchmark-lab',
      verificationMode: config.verificationMode
    });

    console.log('\n=== Web3 AI Security Lab — Benchmark Run Summary ===');
    console.log(`Job ID           : ${job.id}`);
    console.log(`AI Engine        : ${job.aiMode}`);
    console.log(`Verify Mode      : ${job.verificationMode}`);
    console.log(`Documents Scanned: ${job.totalFilesScanned}`);
    console.log(`Candidates Found : ${job.totalCandidates}`);
    console.log(
      `Verdicts         : TP=${job.truePositives}, FP=${job.falsePositives}, Uncertain=${job.uncertainCount}`
    );
    console.log(`Active Targets   : ${job.activeTargetsFound}`);

    if (job.benchmark) {
      const { regexBaseline: r, aiSemantic: a, falsePositiveReductionPct } = job.benchmark;
      console.log('\n--- Regex Baseline vs. AI Semantic Classification ---');
      console.log(
        `Regex Baseline   : Precision=${(r.precision * 100).toFixed(1)}% | Recall=${(r.recall * 100).toFixed(1)}% | F1=${(r.f1 * 100).toFixed(1)}% | FPR=${(r.fpr * 100).toFixed(1)}%`
      );
      console.log(
        `AI Semantic      : Precision=${(a.precision * 100).toFixed(1)}% | Recall=${(a.recall * 100).toFixed(1)}% | F1=${(a.f1 * 100).toFixed(1)}% | FPR=${(a.fpr * 100).toFixed(1)}%`
      );
      console.log(`FP Reduction     : ${falsePositiveReductionPct.toFixed(1)}%`);
    }

    console.log('\n--- Sample Redacted Findings ---');
    for (const f of findings) {
      const targets = f.verifications
        .map((v) => `${v.target}:${v.status}${v.nativeBalance ? `(${v.nativeBalance} ${v.nativeSymbol ?? ''})` : ''}`)
        .join(', ');
      console.log(
        `[${f.sampleId ?? f.id}] ${f.ai.verdict.padEnd(14)} | risk=${f.overallRisk.padEnd(8)} | ${f.redacted.secretType.padEnd(17)} | ${f.redacted.maskedPreview} | ${targets || 'filtered'}`
      );
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error('Benchmark run failed:', err);
  process.exit(1);
});
