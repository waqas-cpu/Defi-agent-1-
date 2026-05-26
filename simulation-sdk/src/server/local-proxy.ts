import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Layer2Pipeline } from "../pipeline/layer2-pipeline.js";
import type { Layer2Request } from "../types/index.js";

const PORT = Number(process.env.LAYER2_PORT ?? 8788);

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
  res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

export function startLayer2Proxy(): ReturnType<typeof createServer> {
  const pipeline = new Layer2Pipeline();

  const server = createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/health") {
      return json(res, 200, { status: "ok", layer: "simulation", port: PORT });
    }

    if (req.method === "POST" && url === "/v1/layer2/simulate") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw) as Layer2Request;
        const result = await pipeline.simulate(body);
        return json(res, 200, result);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return json(res, 400, { error: message });
      }
    }

    return json(res, 404, { error: "Not found" });
  });

  server.listen(PORT, () => {
    console.log(`Layer 2 simulation proxy http://127.0.0.1:${PORT}`);
    console.log("  POST /v1/layer2/simulate");
    console.log("  GET  /health");
  });

  return server;
}
