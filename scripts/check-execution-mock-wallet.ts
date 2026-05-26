/**
 * Verify Layer 4 execution with the documented mock wallet (Hardhat account #0).
 * Run: npm run check:execution-mock
 */
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

import { Layer4Pipeline } from "../execution-sdk/src/pipeline/layer4-pipeline.js";
import {
  applyMockExecutionWalletToEnv,
  describeMockExecutionWallet,
} from "../execution-sdk/src/crypto/mock-wallet.js";
import {
  assertBlockingGatesPassed,
  sampleL4Bundle,
} from "../execution-sdk/src/test-fixtures/l4-sample-bundle.js";

applyMockExecutionWalletToEnv();

const wallet = describeMockExecutionWallet();

async function main(): Promise<void> {
  console.log("\n=== Layer 4 mock wallet check ===\n");
  console.log(`  label:      ${wallet.label}`);
  console.log(`  address:    ${wallet.address}`);
  console.log(`  privateKey: ${wallet.privateKey.slice(0, 10)}…${wallet.privateKey.slice(-6)} (dev only)`);

  const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
  const res = await pipeline.execute({
    signedBundle: sampleL4Bundle(),
    dryRun: true,
    txValueUsd: 100,
    mevSandwichRisk: "low",
  });

  console.log("\n--- pipeline result ---");
  console.log(`  executed:  ${res.executed}`);
  console.log(`  dryRun:    ${res.dryRun}`);
  console.log(`  bundle:    ${res.executionBundle?.version ?? "none"}`);
  console.log(`  signer:    ${res.executionBundle?.metadata.account ?? "n/a"}`);

  for (const g of res.gateResults) {
    console.log(`  ${g.gateId}: ${g.passed ? "PASS" : "FAIL"}`);
  }

  if (res.errors?.length) {
    for (const e of res.errors) console.log(`  err ${e.code}: ${e.message}`);
  }

  if (!res.executed) {
    console.error("\nFAIL: pipeline did not execute with mock wallet\n");
    process.exit(1);
  }

  if (res.executionBundle?.metadata.account !== wallet.address) {
    console.error("\nFAIL: bundle signer does not match mock wallet address\n");
    process.exit(1);
  }

  assertBlockingGatesPassed(res.gateResults);
  console.log("\nOK: mock wallet signed dry-run; all blocking gates passed\n");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
