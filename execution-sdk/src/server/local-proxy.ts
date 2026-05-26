import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isProductionEnv } from "../config/resolve-config.js";
import {
  applyMockExecutionWalletToEnv,
  describeMockExecutionWallet,
  resolveExecutionPrivateKey,
} from "../crypto/mock-wallet.js";
import { isValidExecutionPrivateKey } from "../crypto/private-key.js";
import { Layer4Pipeline } from "../pipeline/layer4-pipeline.js";

if (
  !isProductionEnv() &&
  !isValidExecutionPrivateKey(process.env.EXECUTION_PRIVATE_KEY)
) {
  applyMockExecutionWalletToEnv();
}

const PORT = Number(process.env.LAYER4_PORT ?? 8790);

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

export function startLayer4Proxy(): ReturnType<typeof createServer> {
  const pipeline = new Layer4Pipeline();

  const server = createServer(async (req, res) => {
    const url = req.url ?? "/";

    if (req.method === "GET" && url === "/health") {
      const mock = describeMockExecutionWallet();
      let signer: string | undefined;
      try {
        signer = resolveExecutionPrivateKey({ allowMockFallback: !isProductionEnv() });
      } catch {
        signer = undefined;
      }
      return json(res, 200, {
        status: "ok",
        layer: "execution",
        port: PORT,
        live: process.env.EXECUTION_LIVE === "true",
        mockWallet: mock.address,
        usingMockKey: signer === mock.privateKey,
      });
    }

    if (req.method === "POST" && url === "/v1/layer4/execute") {
      try {
        const raw = await readBody(req);
        const body = JSON.parse(raw, (_k, v) => {
          if (typeof v === "string" && /^\d+n$/.test(v)) return BigInt(v.slice(0, -1));
          return v;
        });
        const result = await pipeline.execute(body);
        return json(res, 200, result);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return json(res, 400, { error: message });
      }
    }

    return json(res, 404, { error: "Not found" });
  });

  server.listen(PORT, () => {
    console.log(`Layer 4 execution proxy http://127.0.0.1:${PORT}`);
    console.log("  POST /v1/layer4/execute");
    console.log("  GET  /health");
  });

  return server;
}
