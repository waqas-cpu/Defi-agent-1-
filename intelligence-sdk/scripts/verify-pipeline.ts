/**
 * End-to-end pipeline verification (requires GROQ_API_KEY in environment).
 * Run: npx tsx scripts/verify-pipeline.ts
 */
import { Layer1Pipeline } from "../src/pipeline/layer1-pipeline.js";

const key = process.env.GROQ_API_KEY;
if (!key) {
  console.error("SKIP live E2E: GROQ_API_KEY not set");
  process.exit(0);
}

const strategy = process.argv[2] ?? "Swap 10 ETH for USDC if price > $2500";

console.log("Strategy:", strategy);
console.log("Running Layer 1 pipeline (live Groq + Pyth)...\n");

const pipeline = new Layer1Pipeline({ groqApiKey: key });
const t0 = Date.now();
const result = await pipeline.process({
  userStrategy: strategy,
  confidenceThreshold: 0.85,
  context: {
    userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 },
  },
});

console.log(JSON.stringify(
  {
    durationMs: Date.now() - t0,
    requestId: result.requestId,
    readyForSimulation: result.readyForSimulation,
    confidence: result.confidence,
    riskLevel: result.riskAssessment.level,
    violations: result.riskAssessment.violations.length,
    actionSteps: result.actionPlan.length,
    reasoningSteps: result.reasoning.steps.length,
    toolCalls: result.reasoning.toolCalls.length,
    gateHashes: result.gateHashes,
    errors: result.errors,
    subsystemMetrics: result.subsystemMetrics,
  },
  null,
  2
));

process.exit(result.readyForSimulation ? 0 : 1);
