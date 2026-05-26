/**
 * Option B: Full L1 → L2 pipeline (requires GROQ_API_KEY; optional ARBITRUM_RPC_URL).
 * Run from repo root: npx tsx scripts/l1-l2-e2e.ts
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

import { Layer1Pipeline } from "../intelligence-sdk/src/pipeline/layer1-pipeline.js";
import { Layer2Pipeline } from "../simulation-sdk/src/pipeline/layer2-pipeline.js";
import { createE2eMarketStub } from "./e2e-market-stub.js";

async function main(): Promise<void> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    console.error("Set GROQ_API_KEY for live L1→L2 E2E");
    process.exit(1);
  }

  const strategy =
    process.argv[2] ?? "Swap 1 ETH for USDC on Uniswap v3 with max 0.5% slippage";

  console.log("Strategy:", strategy);
  console.log("--- Layer 1 ---\n");

  const confidenceThreshold = Number(process.env.E2E_CONFIDENCE_THRESHOLD ?? 0.75);

  const l1 = new Layer1Pipeline({ groqApiKey: groqKey, market: createE2eMarketStub() });
  const l1Result = await l1.process({
    userStrategy: strategy,
    confidenceThreshold,
    context: { userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 } },
  });

  console.log(
    JSON.stringify(
      {
        readyForSimulation: l1Result.readyForSimulation,
        confidence: l1Result.confidence,
        riskLevel: l1Result.riskAssessment.level,
        steps: l1Result.actionPlan.length,
        errors: l1Result.errors,
      },
      null,
      2
    )
  );

  if (!l1Result.readyForSimulation || !l1Result.agentBundle) {
    console.error("\nL1 did not produce agentBundle — stopping.");
    process.exit(1);
  }

  console.log("\n--- Layer 2 ---\n");

  const l2 = new Layer2Pipeline();
  const bundle = {
    ...l1Result.agentBundle,
    metadata: {
      ...l1Result.agentBundle.metadata,
      chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    },
  };
  const l2Result = await l2.simulate({
    agentBundle: bundle,
    network: "arbitrum_sepolia",
  });

  console.log(
    JSON.stringify(
      {
        readyForSigning: l2Result.readyForSigning,
        simulationMode: l2Result.simulationMode,
        network: l2Result.network,
        forkBlock: l2Result.forkBlockNumber?.toString(),
        gasTotalWei: l2Result.gasEstimate.totalWei.toString(),
        mevRisk: l2Result.mevReport.sandwichRisk,
        traceSuccess: l2Result.traceResults.map((t) => t.success),
        validatedPlanVersion: l2Result.validatedPlan?.version,
        errors: l2Result.errors,
      },
      null,
      2
    )
  );

  process.exit(l2Result.readyForSigning ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
