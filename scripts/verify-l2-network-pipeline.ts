/**
 * L2 Network Layer verification (Gates 00–05 per l2_network_layer_gates.md).
 * Run: npm run verify:l2-network
 */
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

import { L2NetworkPipeline } from "../l2-network-sdk/src/pipeline/l2-network-pipeline.js";
import type { L2NetworkResponse } from "../l2-network-sdk/src/types/index.js";
import {
  assertBlockingGatesPassed,
  assertSuccessfulPlan,
  BLOCKING_GATE_IDS,
} from "../l2-network-sdk/src/test-fixtures/pipeline-assertions.js";

function printGates(res: L2NetworkResponse): void {
  for (const id of BLOCKING_GATE_IDS) {
    const g = res.gateResults.find((r) => r.gateId === id);
    const detail = g?.passed ? "PASS" : `FAIL: ${g?.violations.join("; ")}`;
    console.log(`  ${id}: ${detail}`);
  }
  if (res.errors?.length) {
    for (const e of res.errors) console.log(`  err ${e.code}: ${e.message}`);
  }
}

async function main(): Promise<void> {
  const pipeline = new L2NetworkPipeline();
  const scenarios: { name: string; ok: boolean }[] = [];

  const zks = await pipeline.plan({
    targetChain: "zksync",
    intent: "execute",
    dryRun: true,
  });
  console.log("\n--- zksync_primary ---");
  console.log(`  ready: ${zks.readyForExecution}`);
  console.log(`  chain: ${zks.networkPlan?.resolvedChain}`);
  printGates(zks);
  try {
    assertSuccessfulPlan(zks);
    scenarios.push({ name: "zksync_primary", ok: true });
    console.log("  OK: l2-net-v1 + all blocking gates + g5 proof");
  } catch (e) {
    scenarios.push({ name: "zksync_primary", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const arb = await pipeline.plan({
    targetChain: "auto",
    intent: "swap",
    protocol: "gmx",
    dryRun: true,
  });
  console.log("\n--- arbitrum_fallback_gmx ---");
  console.log(`  resolved: ${arb.networkPlan?.resolvedChain}`);
  console.log(`  transport: ${arb.routing?.transport}`);
  printGates(arb);
  try {
    if (arb.networkPlan?.resolvedChain !== "arbitrum") {
      throw new Error("expected arbitrum resolution");
    }
    assertSuccessfulPlan(arb);
    scenarios.push({ name: "arbitrum_fallback_gmx", ok: true });
    console.log("  OK: GMX routed to Arbitrum");
  } catch (e) {
    scenarios.push({ name: "arbitrum_fallback_gmx", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const bridge = await pipeline.plan({
    targetChain: "arbitrum",
    intent: "bridge",
    bridge: {
      type: "ccip",
      recipient: "0x0000000000000000000000000000000000000002",
    },
    dryRun: true,
  });
  console.log("\n--- ccip_bridge_dry ---");
  const g4 = bridge.gateResults.find((g) => g.gateId === "L2-NET-GATE-04");
  console.log(`  router: ${(g4?.metadata as { router?: string })?.router}`);
  printGates(bridge);
  try {
    assertBlockingGatesPassed(bridge.gateResults);
    if (g4?.metadata?.router !== "ccip") throw new Error("expected ccip router");
    if (!bridge.networkPlan?.bridge?.receiverEncoding) {
      throw new Error("missing CCIP receiver encoding");
    }
    scenarios.push({ name: "ccip_bridge_dry", ok: true });
    console.log("  OK: CCIP bridge gate + receiver encoding");
  } catch (e) {
    scenarios.push({ name: "ccip_bridge_dry", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const blocked = await pipeline.plan({
    targetChain: "arbitrum",
    intent: "withdraw_l1",
    bridge: { type: "native" },
    slaFastLiquidity: true,
    dryRun: false,
  });
  console.log("\n--- withdrawal_sla_block ---");
  console.log(`  ready: ${blocked.readyForExecution} (expect false)`);
  printGates(blocked);
  try {
    if (blocked.readyForExecution) throw new Error("expected readyForExecution=false");
    const g2 = blocked.gateResults.find((g) => g.gateId === "L2-NET-GATE-02");
    if (!g2 || g2.passed) throw new Error("G02 must FAIL for native + fast SLA");
    scenarios.push({ name: "withdrawal_sla_block", ok: true });
    console.log("  OK: 7-day withdrawal SLA enforced");
  } catch (e) {
    scenarios.push({ name: "withdrawal_sla_block", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const passed = scenarios.filter((s) => s.ok).length;
  console.log(`\n=== L2 Network pipeline: ${passed}/${scenarios.length} scenarios OK ===\n`);
  process.exit(passed === scenarios.length ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
