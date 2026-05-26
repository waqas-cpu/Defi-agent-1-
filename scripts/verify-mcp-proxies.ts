/**
 * Verify MCP HTTP wiring for L1–L4 proxies.
 * Run: npm run verify:mcp-proxies
 * Requires: npm run start:l1 && start:l2 && start:l3 && start:l4
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

import { Layer1HttpClient, resolveLayer1BaseUrl } from "../mcp-server/src/layer1-client.js";
import { Layer2HttpClient, resolveLayer2BaseUrl } from "../mcp-server/src/layer2-client.js";
import { Layer3HttpClient, resolveLayer3BaseUrl } from "../mcp-server/src/layer3-client.js";
import { Layer4HttpClient, resolveLayer4BaseUrl } from "../mcp-server/src/layer4-client.js";

type Health = { status?: string };

const fixtureAgentBundle = {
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
        slippage: 0.005,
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
    actorId: "mcp-verify",
    ideSession: "mcp-verify",
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    timestamp: new Date().toISOString(),
  },
};

async function checkHealth(
  name: string,
  url: string,
  fn: () => Promise<unknown>
): Promise<void> {
  try {
    const h = (await fn()) as Health;
    const ok = h.status === "ok";
    console.log(`  ${ok ? "OK" : "FAIL"}  ${name} (${url}) status=${h.status ?? "?"}`);
    if (!ok) process.exitCode = 1;
  } catch (e) {
    console.log(`  FAIL  ${name} (${url}) — ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  console.log("=== MCP proxy wiring (L1–L4) ===\n");

  await checkHealth("L1", resolveLayer1BaseUrl(), () => new Layer1HttpClient().health());
  await checkHealth("L2", resolveLayer2BaseUrl(), () => new Layer2HttpClient().health());
  await checkHealth("L3", resolveLayer3BaseUrl(), () => new Layer3HttpClient().health());
  await checkHealth("L4", resolveLayer4BaseUrl(), () => new Layer4HttpClient().health());

  if (process.exitCode === 1) {
    console.error("\nStart missing proxies:");
    console.error("  npm run start:l1  npm run start:l2  npm run start:l3  npm run start:l4\n");
    process.exit(1);
  }

  const l1 = new Layer1HttpClient();
  let agentBundle: Record<string, unknown> = fixtureAgentBundle;
  try {
    const l1r = (await l1.process({
      userStrategy: "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage",
      confidenceThreshold: Number(process.env.E2E_CONFIDENCE_THRESHOLD ?? 0.7),
      context: { userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 } },
    })) as { agentBundle?: Record<string, unknown>; errors?: unknown };
    if (l1r.agentBundle) {
      agentBundle = l1r.agentBundle;
      console.log("\n  OK  L1 process → agentBundle (live Groq)");
    } else {
      console.log("\n  SKIP L1 process (fixture bundle) —", JSON.stringify(l1r.errors ?? "no bundle"));
    }
  } catch (e) {
    console.log("\n  SKIP L1 process (fixture bundle) —", e instanceof Error ? e.message : e);
  }

  const l2r = (await new Layer2HttpClient().simulate({
    agentBundle,
    forceMode: "deterministic",
  })) as { readyForSigning?: boolean; validatedPlan?: unknown; requestId?: string };

  if (!l2r.readyForSigning || !l2r.validatedPlan) {
    console.error("\nFAIL: L2 simulate did not return validatedPlan");
    process.exit(1);
  }
  console.log("  OK  L2 simulate → validatedPlan");

  const l3r = (await new Layer3HttpClient().sign({
    layer2: {
      requestId: l2r.requestId ?? "mcp-verify",
      readyForSigning: true,
      validatedPlan: l2r.validatedPlan,
    },
    chainId: Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    txValueUsd: 100,
  })) as { signedBundle?: unknown; readyForExecution?: boolean };

  if (!l3r.signedBundle) {
    console.error("\nFAIL: L3 sign did not return signedBundle");
    process.exit(1);
  }
  console.log("  OK  L3 sign → signedBundle");

  const l4r = (await new Layer4HttpClient().execute({
    signedBundle: l3r.signedBundle,
    dryRun: true,
    txValueUsd: 100,
  })) as { executed?: boolean };

  if (!l4r.executed) {
    console.error("\nFAIL: L4 execute dry-run did not execute");
    process.exit(1);
  }
  console.log("  OK  L4 execute → dry-run executed");

  console.log("\nOK: MCP L1→L4 HTTP stack verified\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
