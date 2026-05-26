/**
 * Layer 3 PQC pipeline verification (G0→G6) with mock L2 handoff.
 * Run: npx tsx scripts/verify-pqc-pipeline.ts
 */
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

process.env.PQC_FAST_MODE ??= "1";
process.env.PQC_ALLOW_EPHEMERAL_KEYSTORE ??= "1";
process.env.PQC_ALLOW_MOCK_ZK ??= "1";

import { Layer3Pipeline } from "../pqc-sdk/src/pipeline/layer3-pipeline.js";
import type { Layer3Request } from "../pqc-sdk/src/types/index.js";
import type { Hex } from "viem";

async function main(): Promise<void> {
const tempDir = await mkdtemp(join(tmpdir(), "pqc-verify-"));
process.env.PQC_KEYSTORE_PATH = join(tempDir, "keys.enc.json");

const samplePlan: Layer3Request["layer2"]["validatedPlan"] = {
  version: "l2-v1",
  network: "arbitrum_sepolia",
  steps: [
    {
      stepIndex: 0,
      calldata: "0xdeadbeef" as Hex,
      to: "0x0000000000000000000000000000000000000001",
      value: 0n,
      gasLimit: 300_000n,
    },
  ],
  proofs: {
    g1: `0x${"1".repeat(64)}` as Hex,
    g2: `0x${"2".repeat(64)}` as Hex,
    g3: `0x${"3".repeat(64)}` as Hex,
    g4: `0x${"4".repeat(64)}` as Hex,
    g5: `0x${"5".repeat(64)}` as Hex,
  },
  l1BundleProofs: { g1: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Hex },
  metadata: { simulatedAt: new Date().toISOString(), simulationMode: "deterministic" },
};

async function runCase(label: string, req: Layer3Request): Promise<boolean> {
  const pipeline = new Layer3Pipeline({ config: { skipSphincsAttestation: true } });
  const t0 = Date.now();
  const result = await pipeline.sign(req);
  const failed = result.gateResults.filter((g) => !g.passed);

  console.log(`\n--- ${label} ---`);
  console.log(`  readyForExecution:  ${result.readyForExecution}`);
  console.log(`  quantum score:      ${result.quantumReadinessScore}`);
  console.log(`  bundle version:     ${result.signedBundle?.version ?? "n/a"}`);
  console.log(`  dilithium scheme:   ${result.signedBundle?.dilithium.scheme ?? "n/a"}`);
  console.log(`  zk mode:            ${result.signedBundle?.zk?.mode ?? "n/a"}`);
  console.log(`  duration ms:        ${result.totalDurationMs} (wall ${Date.now() - t0})`);
  for (const g of result.gateResults) {
    console.log(`  gate ${g.gateId}: ${g.passed ? "PASS" : "FAIL"} (${g.violations.length} violations)`);
  }
  if (failed.length) {
    for (const g of failed) {
      for (const v of g.violations) console.log(`    ! ${g.gateId}: ${v}`);
    }
  }
  if (result.errors?.length) {
    for (const e of result.errors) console.log(`    err ${e.code}: ${e.message}`);
  }
  return result.readyForExecution;
}

let passed = 0;
const total = 2;

if (
  await runCase("standard_swap_sign", {
    layer2: { requestId: "verify-1", readyForSigning: true, validatedPlan: samplePlan },
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    txValueUsd: 100,
    complianceInputs: {
      positionSize: 1000n,
      riskThreshold: 5000n,
      maxSlippageBps: 30n,
    },
  })
) {
  passed++;
}

if (
  await runCase("high_value_guardian_fail", {
    layer2: { requestId: "verify-2", readyForSigning: true, validatedPlan: samplePlan },
    chainId: 421614,
    txValueUsd: 75_000,
    guardianSignatures: {},
    complianceInputs: {
      positionSize: 1000n,
      riskThreshold: 5000n,
      maxSlippageBps: 30n,
    },
  }) === false
) {
  passed++;
  console.log("  (expected halt for >$50k without guardian signatures)");
}

await rm(tempDir, { recursive: true, force: true });

console.log(`\n=== PQC pipeline: ${passed}/${total} scenarios OK ===\n`);
process.exit(passed === total ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
