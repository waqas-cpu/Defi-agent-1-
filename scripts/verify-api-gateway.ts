/**
 * Verify API gateway → backend pipeline.
 * Run: npm run verify:api-gateway
 * Requires: start:l1–l4 and start:api
 */
import { loadRootEnv } from "./load-env.js";
loadRootEnv();

const base = process.env.API_GATEWAY_URL?.trim() || `http://127.0.0.1:${process.env.API_GATEWAY_PORT ?? 8800}`;

async function get(path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15_000) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {} };
}

async function post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {} };
}

async function main(): Promise<void> {
  console.log(`=== API Gateway (${base}) ===\n`);

  const health = await get("/health");
  const h = health.body as { status?: string; backends?: Record<string, { ok: boolean }> };
  console.log(`GET /health → ${health.status} (${h.status ?? "?"})`);
  const backends = h.backends ?? {};
  for (const [k, v] of Object.entries(backends)) {
    console.log(`  ${v.ok ? "OK" : "FAIL"}  ${k}`);
  }

  const required = ["layer1", "layer2", "layer3", "layer4"] as const;
  if (!required.every((k) => backends[k]?.ok)) {
    console.error("\nFAIL: start all backend proxies (npm run start:l1 … start:l4)");
    process.exit(1);
  }

  const run = await post("/v1/agent/run", {
    userStrategy: "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage",
    confidenceThreshold: 0.75,
    dryRun: true,
    forceDeterministic: true,
  });

  const r = run.body as {
    status?: string;
    stages?: { l1: { ok: boolean }; l2: { ok: boolean }; l3: { ok: boolean }; l4: { ok: boolean } };
    durationMs?: number;
  };

  console.log(`\nPOST /v1/agent/run → HTTP ${run.status}`);
  console.log(`  pipeline status: ${r.status ?? "?"}`);
  console.log(`  stages: L1=${r.stages?.l1.ok} L2=${r.stages?.l2.ok} L3=${r.stages?.l3.ok} L4=${r.stages?.l4.ok}`);
  console.log(`  durationMs: ${r.durationMs ?? "?"}`);

  if (r.status !== "completed" || run.status !== 200) {
    console.error("\nFAIL: agent run did not complete");
    process.exit(1);
  }

  console.log("\nOK: Frontend API gateway pipeline verified\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  console.error("\nHint: npm run start:api  (and start:l1 … start:l4)");
  process.exit(1);
});
