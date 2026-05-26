/**
 * Full L1 → L2 → L3 pipeline (requires GROQ_API_KEY).
 * Run: npm run test:e2e:full
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

import { Layer1Pipeline } from "../intelligence-sdk/src/pipeline/layer1-pipeline.js";
import { Layer2Pipeline } from "../simulation-sdk/src/pipeline/layer2-pipeline.js";
import { Layer3Pipeline } from "../pqc-sdk/src/pipeline/layer3-pipeline.js";
import { createE2eMarketStub } from "./e2e-market-stub.js";

async function main(): Promise<void> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    console.error("Set GROQ_API_KEY for L1→L2→L3 E2E");
    process.exit(1);
  }

  process.env.PQC_KEYSTORE_PATH ??= "pqc-sdk/.keystore/keys.enc.json";
  process.env.PQC_ALLOW_EPHEMERAL_KEYSTORE ??= "1";
  process.env.PQC_FAST_MODE ??= "1";

  const strategy =
    process.argv[2] ?? "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage";

  const confidenceThreshold = Number(process.env.E2E_CONFIDENCE_THRESHOLD ?? 0.75);

  const l1 = new Layer1Pipeline({ groqApiKey: groqKey, market: createE2eMarketStub() });
  const l1Result = await l1.process({
    userStrategy: strategy,
    confidenceThreshold,
  });

  if (!l1Result.readyForSimulation || !l1Result.agentBundle) {
    console.error("L1 failed:", l1Result.errors);
    process.exit(1);
  }

  const l2 = new Layer2Pipeline();
  const l2Result = await l2.simulate({
    agentBundle: {
      ...l1Result.agentBundle,
      metadata: {
        ...l1Result.agentBundle.metadata,
        chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
      },
    },
    network: "arbitrum_sepolia",
    forceMode: "deterministic",
  });

  if (!l2Result.readyForSigning) {
    console.error("L2 failed:", l2Result.errors);
    process.exit(1);
  }

  const l3 = new Layer3Pipeline();
  const l3Result = await l3.sign({
    layer2: {
      requestId: l2Result.requestId,
      readyForSigning: l2Result.readyForSigning,
      ...(l2Result.validatedPlan ? { validatedPlan: l2Result.validatedPlan } : {}),
    },
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    txValueUsd: 100,
    complianceInputs: {
      positionSize: 1000n,
      riskThreshold: 5000n,
      maxSlippageBps: 30n,
    },
  });

  console.log(
    JSON.stringify(
      {
        l1: { ready: l1Result.readyForSimulation, confidence: l1Result.confidence },
        l2: { ready: l2Result.readyForSigning, mode: l2Result.simulationMode },
        l3: {
          ready: l3Result.readyForExecution,
          score: l3Result.quantumReadinessScore,
          bundle: l3Result.signedBundle?.version,
          dilithium: l3Result.signedBundle?.dilithium.scheme,
          action: l3Result.recommendedAction,
          gateCount: l3Result.gateResults.length,
          errors: l3Result.errors,
        },
      },
      null,
      2
    )
  );

  process.exit(l3Result.readyForExecution ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
