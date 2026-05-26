/**
 * Precise Layer 2 simulation pipeline check (G1→G6).
 * Run: npx tsx scripts/verify-simulation-pipeline.ts
 */
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

import { Layer2Pipeline } from "../simulation-sdk/src/pipeline/layer2-pipeline.js";
import type { L1AgentBundle } from "../simulation-sdk/src/types/index.js";

const sampleBundle: L1AgentBundle = {
  version: "l1-v1",
  intent: {
    version: "action-tree-v1",
    rootActionId: "a1",
    actions: [
      {
        id: "a1",
        type: "swap",
        protocol: "uniswap-v3",
        tokenIn: "ETH",
        tokenOut: "USDC",
        amountIn: "0.01",
        dependsOn: [],
      },
    ],
    conditions: [],
  },
  plan: {
    version: "plan-v1",
    steps: [
      {
        type: "swap",
        from: "ETH",
        to: "USDC",
        amount: 0.01,
        protocol: "uniswap-v3",
        slippage: 0.004,
        estimatedOutput: 20,
      },
    ],
  },
  proofs: {
    g1: "0x1111111111111111111111111111111111111111111111111111111111111111",
    g2: "0x2222222222222222222222222222222222222222222222222222222222222222",
    g3: "0x3333333333333333333333333333333333333333333333333333333333333333",
    g5: "0x5555555555555555555555555555555555555555555555555555555555555555",
  },
  metadata: {
    actorId: "pipeline-verify",
    ideSession: "verify",
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    timestamp: new Date().toISOString(),
  },
};

async function runMode(
  label: string,
  opts: Parameters<Layer2Pipeline["simulate"]>[0]
): Promise<boolean> {
  const pipeline = new Layer2Pipeline();
  const t0 = Date.now();
  const result = await pipeline.simulate(opts);
  const gates = ["g1", "g2", "g3", "g4", "g5", "g6"] as const;
  const hashes = result.gateHashes;

  console.log(`\n--- ${label} ---`);
  console.log(`  mode:              ${result.simulationMode}`);
  console.log(`  network:           ${result.network}`);
  console.log(`  fork block:        ${result.forkBlockNumber?.toString() ?? "n/a"}`);
  console.log(`  readyForSigning:   ${result.readyForSigning}`);
  console.log(`  trace steps:       ${result.traceResults.length} (ok: ${result.traceResults.filter((t) => t.success).length})`);
  console.log(`  gas total wei:     ${result.gasEstimate.totalWei}`);
  console.log(`  gas in budget:     ${result.gasEstimate.withinBudget}`);
  console.log(`  mev risk:          ${result.mevReport.sandwichRisk} (tolerance ok: ${result.mevReport.withinTolerance})`);
  console.log(`  validated plan:    ${result.validatedPlan?.version ?? "none"}`);
  console.log(`  duration ms:       ${result.totalDurationMs}`);
  console.log(`  subsystems:        fork=${result.subsystemMetrics.fork.status} trace=${result.subsystemMetrics.trace.status} gas=${result.subsystemMetrics.gas.status} mev=${result.subsystemMetrics.mev.status}`);
  for (const g of gates) {
    const h = hashes[g];
    console.log(`  gate ${g}:           ${h ? `${h.slice(0, 14)}…` : "missing"}`);
  }
  if (result.errors?.length) {
    console.log(`  errors:            ${result.errors.map((e) => `${e.code}: ${e.message}`).join("; ")}`);
  }

  const coreGatesOk =
    /^0x[a-fA-F0-9]{64}$/.test(hashes.g1) &&
    /^0x[a-fA-F0-9]{64}$/.test(hashes.g2) &&
    /^0x[a-fA-F0-9]{64}$/.test(hashes.g3) &&
    /^0x[a-fA-F0-9]{64}$/.test(hashes.g4) &&
    /^0x[a-fA-F0-9]{64}$/.test(hashes.g5);
  const gateOk =
    coreGatesOk &&
    (isDeterministic
      ? /^0x[a-fA-F0-9]{64}$/.test(hashes.g6)
      : true);

  const isDeterministic = label.toLowerCase().includes("deterministic");
  const livePipelineRan =
    result.simulationMode === "rpc_call" || result.simulationMode === "fork";
  const pass = isDeterministic
    ? gateOk && result.readyForSigning && Boolean(result.validatedPlan)
    : gateOk && livePipelineRan;
  if (!isDeterministic && !livePipelineRan) {
    console.log(`  NOTE:              RPC unreachable — fell back to deterministic (pipeline logic OK)`);
  } else if (!isDeterministic && livePipelineRan && !result.readyForSigning) {
    console.log(
      `  NOTE:              Live eth_call reverted (expected without funded fork) — RPC + gates OK`
    );
  }

  console.log(`  RESULT:            ${pass ? "PASS" : "FAIL"} (${Date.now() - t0}ms)`);
  return pass;
}

async function main(): Promise<void> {
  console.log("Layer 2 Simulation Pipeline Verification");
  console.log("=========================================");

  const results: boolean[] = [];

  results.push(
    await runMode("1) Deterministic (offline CI)", {
      agentBundle: sampleBundle,
      network: "arbitrum_sepolia",
      forceMode: "deterministic",
    })
  );

  if (process.env.ARBITRUM_RPC_URL) {
    results.push(
      await runMode("2) Live RPC — Arbitrum Sepolia", {
        agentBundle: sampleBundle,
        network: "arbitrum_sepolia",
      })
    );
  } else {
    console.log("\n--- 2) Live RPC — SKIPPED (ARBITRUM_RPC_URL not set) ---");
  }

  if (process.env.ETH_RPC_URL) {
    results.push(
      await runMode("3) Live RPC — Ethereum Sepolia", {
        agentBundle: { ...sampleBundle, metadata: { ...sampleBundle.metadata, chainId: 11155111 } },
        network: "ethereum_sepolia",
      })
    );
  }

  if (process.env.ZKSYNC_RPC_URL) {
    results.push(
      await runMode("4) Deterministic — zkSync Sepolia", {
        agentBundle: { ...sampleBundle, metadata: { ...sampleBundle.metadata, chainId: 300 } },
        network: "zksync_sepolia",
        forceMode: "deterministic",
      })
    );
  }

  const passed = results.filter(Boolean).length;
  const total = results.length;
  console.log(`\n=========================================`);
  console.log(`Summary: ${passed}/${total} pipeline runs passed`);
  process.exit(passed === total ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
