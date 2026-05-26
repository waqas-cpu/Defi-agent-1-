/**
 * Verify MCP Layer 1 HTTP wiring against the local proxy.
 * Run: npm run verify:mcp-l1  (requires npm run start:l1)
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

import { Layer1HttpClient, resolveLayer1BaseUrl } from "../mcp-server/src/layer1-client.js";

async function main(): Promise<void> {
  const base = resolveLayer1BaseUrl();
  console.log(`=== MCP → L1 proxy (${base}) ===\n`);

  const client = new Layer1HttpClient(base);

  const health = await client.health();
  console.log("GET /health:", JSON.stringify(health, null, 2));

  const result = await client.process({
    userStrategy: "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage",
    confidenceThreshold: 0.75,
  });
  const r = result as { readyForSimulation?: boolean; confidence?: number; requestId?: string };
  console.log("\nPOST /v1/layer1/process:");
  console.log(`  requestId: ${r.requestId ?? "n/a"}`);
  console.log(`  readyForSimulation: ${r.readyForSimulation ?? false}`);
  console.log(`  confidence: ${r.confidence ?? "n/a"}`);

  if (!r.readyForSimulation) {
    console.error("\nFAIL: L1 did not produce agentBundle");
    process.exit(1);
  }
  console.log("\nOK: MCP Layer 1 HTTP wiring verified\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  console.error("\nHint: start L1 proxy first — npm run start:l1");
  process.exit(1);
});
