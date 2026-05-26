/**
 * Full L1 → L2 → L3 → L4 stack (dry-run execution).
 * Run: npm run test:e2e:stack
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

import { Layer1Pipeline } from "../intelligence-sdk/src/pipeline/layer1-pipeline.js";
import { Layer2Pipeline } from "../simulation-sdk/src/pipeline/layer2-pipeline.js";
import { Layer3Pipeline } from "../pqc-sdk/src/pipeline/layer3-pipeline.js";
import { Layer4Pipeline } from "../execution-sdk/src/pipeline/layer4-pipeline.js";
import { applyMockExecutionWalletToEnv } from "../execution-sdk/src/crypto/mock-wallet.js";
import { createE2eMarketStub } from "./e2e-market-stub.js";

async function main(): Promise<void> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    console.error("Set GROQ_API_KEY");
    process.exit(1);
  }

  process.env.PQC_FAST_MODE ??= "1";
  process.env.PQC_ALLOW_EPHEMERAL_KEYSTORE ??= "1";
  if (!process.env.EXECUTION_PRIVATE_KEY?.trim()) {
    applyMockExecutionWalletToEnv();
  }

  const strategy =
    process.argv[2] ?? "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage";

  const confidenceThreshold = Number(process.env.E2E_CONFIDENCE_THRESHOLD ?? 0.75);

  const l1 = await new Layer1Pipeline({
    groqApiKey: groqKey,
    market: createE2eMarketStub(),
  }).process({
    userStrategy: strategy,
    confidenceThreshold,
  });
  if (!l1.agentBundle) {
    console.error("L1 failed:", {
      readyForSimulation: l1.readyForSimulation,
      confidence: l1.confidence,
      risk: l1.riskAssessment,
      errors: l1.errors,
    });
    process.exit(1);
  }

  const l2 = await new Layer2Pipeline().simulate({
    agentBundle: {
      ...l1.agentBundle,
      metadata: {
        ...l1.agentBundle.metadata,
        chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
      },
    },
    network: "arbitrum_sepolia",
    forceMode: "deterministic",
  });
  if (!l2.validatedPlan) {
    console.error("L2 failed:", l2.errors);
    process.exit(1);
  }

  const l3 = await new Layer3Pipeline().sign({
    layer2: {
      requestId: l2.requestId,
      readyForSigning: true,
      validatedPlan: l2.validatedPlan,
    },
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    txValueUsd: 100,
    complianceInputs: { positionSize: 1000n, riskThreshold: 5000n, maxSlippageBps: 30n },
  });
  if (!l3.signedBundle) {
    console.error("L3 failed:", l3.errors);
    process.exit(1);
  }

  const l4 = await new Layer4Pipeline().execute({
    signedBundle: l3.signedBundle,
    dryRun: true,
    txValueUsd: 100,
    mevSandwichRisk: l2.mevReport.sandwichRisk,
  });

  console.log(
    JSON.stringify(
      {
        l1: l1.readyForSimulation,
        l2: l2.readyForSigning,
        l3: l3.readyForExecution,
        l4: { executed: l4.executed, dryRun: l4.dryRun, bundle: l4.executionBundle?.version },
      },
      null,
      2
    )
  );
  process.exit(l4.executed ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
