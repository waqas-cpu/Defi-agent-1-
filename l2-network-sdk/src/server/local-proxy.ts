import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { L2NetworkPipeline } from "../pipeline/l2-network-pipeline.js";
import { envHealthSummary } from "../validation/env-schema.js";
import { isLiveMode, isProductionEnv } from "../config/resolve-config.js";

const PORT = Number(process.env.L2_NETWORK_PORT ?? 8786);
const MAX_BODY_BYTES = Number(process.env.L2_NETWORK_MAX_BODY ?? 256_000);

function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

export function startL2NetworkProxy(): ReturnType<typeof createServer> {
  const pipeline = new L2NetworkPipeline();

  const server = createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/health") {
      const env = envHealthSummary();
      const status = env.production && !env.envGatePassed ? 503 : 200;
      return json(res, status, {
        status: status === 200 ? "ok" : "degraded",
        layer: "l2-network",
        port: PORT,
        production: env.production,
        live: env.live,
        envGatePassed: env.envGatePassed,
        ...(env.violations.length ? { envViolations: env.violations } : {}),
      });
    }

    if (req.method === "POST" && url === "/v1/l2-network/plan") {
      try {
        const raw = await readBody(req, MAX_BODY_BYTES);
        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return json(res, 400, { error: "INVALID_JSON" });
        }
        const result = await pipeline.plan(body);
        return json(res, result.overallPassed ? 200 : 422, result);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const status = msg === "PAYLOAD_TOO_LARGE" ? 413 : 400;
        return json(res, status, { error: status === 413 ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST" });
      }
    }

    json(res, 404, { error: "not_found" });
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        event: "l2_network_proxy_start",
        port: PORT,
        production: isProductionEnv(),
        live: isLiveMode(),
      })
    );
  });

  return server;
}
