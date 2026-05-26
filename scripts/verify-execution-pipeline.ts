/**
 * Layer 4 execution pipeline verification (EXEC-GATE-00 → 06).
 * Run: npm run verify:execution
 */
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

import { Layer4Pipeline } from "../execution-sdk/src/pipeline/layer4-pipeline.js";
import type { Layer4Request, Layer4Response } from "../execution-sdk/src/types/index.js";
import { applyMockExecutionWalletToEnv } from "../execution-sdk/src/crypto/mock-wallet.js";
import { isValidExecutionPrivateKey } from "../execution-sdk/src/crypto/private-key.js";
import {
  assertBlockingGatesPassed,
  BLOCKING_GATE_IDS,
  sampleL4Bundle,
} from "../execution-sdk/src/test-fixtures/l4-sample-bundle.js";
if (!isValidExecutionPrivateKey(process.env.EXECUTION_PRIVATE_KEY)) {
  applyMockExecutionWalletToEnv();
}

function printGateResults(res: Layer4Response): void {
  for (const g of res.gateResults) {
    const detail = g.passed ? "PASS" : `FAIL: ${g.violations.join("; ")}`;
    console.log(`  ${g.gateId}: ${detail}`);
  }
  if (res.errors?.length) {
    for (const e of res.errors) console.log(`  err ${e.code}: ${e.message}`);
  }
}

function assertDryRunSuccess(res: Layer4Response): void {
  if (!res.executed) throw new Error("dry_run_execute: expected executed=true");
  if (res.executionBundle?.version !== "l4-v1") {
    throw new Error(`dry_run_execute: expected l4-v1 bundle, got ${res.executionBundle?.version}`);
  }
  if (!res.overallPassed) throw new Error("dry_run_execute: overallPassed should be true");
  assertBlockingGatesPassed(res.gateResults);
  if (!res.executionBundle.proofs.g6?.match(/^0x[a-fA-F0-9]{64}$/)) {
    throw new Error("dry_run_execute: missing EXEC-GATE-06 proof (g6 hash)");
  }
  if (res.executionBundle.receipts[0]?.status !== "dry_run") {
    throw new Error("dry_run_execute: expected dry_run receipt status");
  }
}

function assertHighValueBlocked(res: Layer4Response): void {
  if (res.executed) throw new Error("high_value_safe_block: expected executed=false");
  const g4 = res.gateResults.find((g) => g.gateId === "EXEC-GATE-04");
  if (!g4 || g4.passed) {
    throw new Error("high_value_safe_block: EXEC-GATE-04 must FAIL");
  }
}

async function main(): Promise<void> {
  const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
  const scenarios: { name: string; ok: boolean }[] = [];

  const dry = await pipeline.execute({
    signedBundle: sampleL4Bundle(),
    dryRun: true,
    txValueUsd: 500,
    mevSandwichRisk: "low",
  });
  console.log("\n--- dry_run_execute ---");
  console.log(`  executed: ${dry.executed}`);
  console.log(`  bundle:   ${dry.executionBundle?.version}`);
  console.log(`  gates:    ${BLOCKING_GATE_IDS.length} blocking gates checked`);
  printGateResults(dry);
  try {
    assertDryRunSuccess(dry);
    scenarios.push({ name: "dry_run_execute", ok: true });
    console.log("  OK: all blocking gates PASS, l4-v1 bundle with g6 proof");
  } catch (e) {
    scenarios.push({ name: "dry_run_execute", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const blocked = await pipeline.execute({
    signedBundle: sampleL4Bundle({
      safe: { threshold: 2, guardians: [], signaturesCollected: 0, passed: false },
    }),
    txValueUsd: 80_000,
    dryRun: true,
  });
  console.log("\n--- high_value_safe_block ---");
  console.log(`  executed: ${blocked.executed} (expect false)`);
  printGateResults(blocked);
  try {
    assertHighValueBlocked(blocked);
    scenarios.push({ name: "high_value_safe_block", ok: true });
    console.log("  OK: high-value blocked without Safe approvals");
  } catch (e) {
    scenarios.push({ name: "high_value_safe_block", ok: false });
    console.log(`  FAIL: ${(e as Error).message}`);
  }

  const passed = scenarios.filter((s) => s.ok).length;
  console.log(`\n=== Execution pipeline: ${passed}/${scenarios.length} scenarios OK ===\n`);
  process.exit(passed === scenarios.length ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
