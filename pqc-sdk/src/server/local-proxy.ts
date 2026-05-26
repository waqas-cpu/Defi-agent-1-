import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolveLayer3Config } from "../config/resolve-config.js";
import { Layer3Pipeline } from "../pipeline/layer3-pipeline.js";

const PORT = Number(process.env.LAYER3_PORT ?? 8789);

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

export function startLayer3Proxy(): ReturnType<typeof createServer> {
  const pipeline = new Layer3Pipeline({
    config: resolveLayer3Config({
      gate0: {
        strictEnv:
          process.env.PQC_STRICT_ENV === "true" || process.env.PQC_ENV === "production",
        skipTarballIntegrity: process.env.PQC_ENV !== "production",
      },
    }),
  });

  const server = createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/health") {
      const health = await pipeline.health();
      return json(res, 200, { status: "ok", layer: "pqc", port: PORT, crypto: health });
    }

    if (req.method === "POST" && url === "/v1/layer3/sign") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw, (_k, v) => {
          if (typeof v === "string" && /^\d+n$/.test(v)) return BigInt(v.slice(0, -1));
          return v;
        });
        const result = await pipeline.sign(body);
        return json(res, 200, result);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return json(res, 400, { error: message });
      }
    }

    return json(res, 404, { error: "Not found" });
  });

  server.listen(PORT, () => {
    console.log(`Layer 3 PQC proxy http://127.0.0.1:${PORT}`);
    console.log("  POST /v1/layer3/sign");
    console.log("  GET  /health");
  });

  return server;
}
