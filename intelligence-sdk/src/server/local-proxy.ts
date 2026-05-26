/**
 * Tier 1: Local proxy — Zod validation + risk checks + unified Layer 1 HTTP API for Agentic IDE.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createDevMarketStub } from "../market/dev-market-stub.js";
import { Layer1Pipeline } from "../pipeline/layer1-pipeline.js";
import type { Layer1Request } from "../types/index.js";
import type { SubsystemId } from "../types/index.js";

function useDevMarketStub(): boolean {
  if (process.env.L1_MARKET_LIVE === "true") return false;
  if (process.env.L1_MARKET_STUB === "1") return true;
  return process.env.LAYER1_ENV !== "production";
}

const PORT = Number(process.env.LAYER1_PORT ?? 8787);

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function startLocalProxy(): ReturnType<typeof createServer> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error("GROQ_API_KEY is required for Layer 1 local proxy");
    process.exit(1);
  }

  const pipeline = new Layer1Pipeline({
    groqApiKey: apiKey,
    ...(useDevMarketStub() ? { market: createDevMarketStub() } : {}),
  });
  if (useDevMarketStub()) {
    console.log("  Market: dev stub (set L1_MARKET_LIVE=true for Pyth/Chainlink)");
  }

  const server = createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/health") {
      const subsystems: SubsystemId[] = ["nlp", "groq", "mkt", "risk"];
      const health = Object.fromEntries(
        subsystems.map((id) => [id, pipeline.metrics.snapshot(id, 0)])
      );
      return json(res, 200, { status: "ok", subsystems: health });
    }

    if (req.method === "POST" && url === "/v1/layer1/process") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw) as Layer1Request;
        const result = await pipeline.process(body);
        return json(res, 200, result);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return json(res, 400, { error: message });
      }
    }

    return json(res, 404, { error: "Not found" });
  });

  server.listen(PORT, () => {
    console.log(`Layer 1 local proxy listening on http://127.0.0.1:${PORT}`);
    console.log(`  POST /v1/layer1/process`);
    console.log(`  GET  /health`);
  });

  return server;
}
