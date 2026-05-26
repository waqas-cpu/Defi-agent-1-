import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { checkStackHealth, runAgentPipeline } from "../pipeline/agent-pipeline.js";
import * as backend from "../clients/backend.js";
import type { AgentRunRequest } from "../types/api.js";

const PORT = Number(process.env.API_GATEWAY_PORT ?? 8800);
const CORS_ORIGIN = process.env.API_CORS_ORIGIN?.trim() || "*";
const MAX_BODY = Number(process.env.API_MAX_BODY_BYTES ?? 512_000);

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": CORS_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error(`Body exceeds ${MAX_BODY} bytes`));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function parseJsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readBody(req);
  if (!raw) return {};
  return JSON.parse(raw) as unknown;
}

function apiCatalog() {
  return {
    name: "@defi-agent/api-gateway",
    version: "1.0.0",
    description: "Frontend API — proxies to L1–L4 backend services",
    backends: backend.backendEndpoints(),
    routes: [
      { method: "GET", path: "/health", description: "Gateway + backend health" },
      { method: "GET", path: "/v1", description: "API catalog" },
      { method: "POST", path: "/v1/agent/run", description: "Full L1→L4 pipeline (primary)" },
      { method: "POST", path: "/v1/agent/l1/process", description: "Passthrough L1" },
      { method: "POST", path: "/v1/agent/l2/simulate", description: "Passthrough L2" },
      { method: "POST", path: "/v1/agent/l3/sign", description: "Passthrough L3" },
      { method: "POST", path: "/v1/agent/l4/execute", description: "Passthrough L4" },
      { method: "POST", path: "/v1/l2-network/plan", description: "Passthrough L2 network layer" },
    ],
  };
}

export function startApiGateway(): ReturnType<typeof createServer> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
    const path = url.pathname;

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": CORS_ORIGIN,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      res.end();
      return;
    }

    try {
      if (req.method === "GET" && (path === "/health" || path === "/v1/health")) {
        const health = await checkStackHealth();
        return json(res, health.status === "offline" ? 503 : 200, health);
      }

      if (req.method === "GET" && path === "/v1") {
        return json(res, 200, apiCatalog());
      }

      if (req.method === "POST" && path === "/v1/agent/run") {
        const body = (await parseJsonBody(req)) as AgentRunRequest;
        if (!body?.userStrategy || String(body.userStrategy).length < 10) {
          return json(res, 400, { error: "userStrategy required (min 10 chars)" });
        }
        const result = await runAgentPipeline(body);
        const status = result.status === "completed" ? 200 : result.status === "partial" ? 207 : 422;
        return json(res, status, result);
      }

      if (req.method === "POST" && path === "/v1/agent/l1/process") {
        const body = await parseJsonBody(req);
        const out = await backend.layer1.postAction(body);
        return json(res, 200, out);
      }

      if (req.method === "POST" && path === "/v1/agent/l2/simulate") {
        const body = await parseJsonBody(req);
        const out = await backend.layer2.postAction(body);
        return json(res, 200, out);
      }

      if (req.method === "POST" && path === "/v1/agent/l3/sign") {
        const body = await parseJsonBody(req);
        const out = await backend.layer3.postAction(body, 300_000);
        return json(res, 200, out);
      }

      if (req.method === "POST" && path === "/v1/agent/l4/execute") {
        const body = await parseJsonBody(req);
        const out = await backend.layer4.postAction(body);
        return json(res, 200, out);
      }

      if (req.method === "POST" && path === "/v1/l2-network/plan") {
        const body = await parseJsonBody(req);
        const out = await backend.l2Network.postAction(body);
        return json(res, 200, out);
      }

      return json(res, 404, { error: "Not found", path });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const hint = message.includes("fetch failed") || message.includes("ECONNREFUSED")
        ? "Start backend proxies: npm run start:l1 && start:l2 && start:l3 && start:l4"
        : undefined;
      return json(res, 502, { error: message, ...(hint ? { hint } : {}) });
    }
  });

  server.listen(PORT, () => {
    console.log(`API Gateway http://127.0.0.1:${PORT}`);
    console.log("  GET  /health");
    console.log("  GET  /v1");
    console.log("  POST /v1/agent/run          ← primary frontend endpoint");
    console.log("  POST /v1/agent/l1/process … l4/execute");
    console.log(`  CORS origin: ${CORS_ORIGIN}`);
    console.log("  Backends:", JSON.stringify(backend.backendEndpoints()));
  });

  return server;
}
