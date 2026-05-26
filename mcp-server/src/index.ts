#!/usr/bin/env node
/**
 * MCP stdio server — all layers call local HTTP proxies (L1–L4).
 * Start proxies: npm run start:l1 && npm run start:l2 && npm run start:l3 && npm run start:l4
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { Layer1HttpClient, resolveLayer1BaseUrl } from "./layer1-client.js";
import { Layer2HttpClient, resolveLayer2BaseUrl } from "./layer2-client.js";
import { Layer3HttpClient, resolveLayer3BaseUrl } from "./layer3-client.js";
import { Layer4HttpClient, resolveLayer4BaseUrl } from "./layer4-client.js";
import { layerOfflineResponse } from "./offline.js";

const layer1 = new Layer1HttpClient();
const layer2 = new Layer2HttpClient();
const layer3 = new Layer3HttpClient();
const layer4 = new Layer4HttpClient();

function jsonText(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true as const };
}

const server = new Server(
  { name: "agentic-defi-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "layer1_health",
      description: `Layer 1 health (${resolveLayer1BaseUrl()})`,
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "layer1_process",
      description: "POST /v1/layer1/process on L1 proxy",
      inputSchema: {
        type: "object",
        properties: {
          userStrategy: { type: "string" },
          confidenceThreshold: { type: "number" },
        },
        required: ["userStrategy"],
      },
    },
    {
      name: "layer2_health",
      description: `Layer 2 simulation health (${resolveLayer2BaseUrl()})`,
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "layer2_simulate",
      description: "POST /v1/layer2/simulate on L2 proxy",
      inputSchema: {
        type: "object",
        properties: {
          agentBundle: { type: "object" },
          forceDeterministic: { type: "boolean" },
          network: { type: "string" },
        },
        required: ["agentBundle"],
      },
    },
    {
      name: "layer3_health",
      description: `Layer 3 PQC health (${resolveLayer3BaseUrl()})`,
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "layer3_sign",
      description: "POST /v1/layer3/sign on L3 proxy",
      inputSchema: {
        type: "object",
        properties: {
          layer2Response: { type: "object" },
          chainId: { type: "number" },
          txValueUsd: { type: "number" },
        },
        required: ["layer2Response"],
      },
    },
    {
      name: "layer4_health",
      description: `Layer 4 execution health (${resolveLayer4BaseUrl()})`,
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "layer4_execute",
      description: "POST /v1/layer4/execute on L4 proxy",
      inputSchema: {
        type: "object",
        properties: {
          layer3Response: { type: "object" },
          dryRun: { type: "boolean" },
          txValueUsd: { type: "number" },
          mevSandwichRisk: { type: "string" },
        },
        required: ["layer3Response"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "layer1_health") {
    try {
      return { content: [{ type: "text", text: jsonText(await layer1.health()) }] };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return layerOfflineResponse("layer1", resolveLayer1BaseUrl(), "npm run start:l1", message);
    }
  }

  if (name === "layer1_process") {
    const parsed = z
      .object({
        userStrategy: z.string().min(10),
        confidenceThreshold: z.number().min(0).max(1).optional(),
      })
      .parse(args ?? {});
    try {
      const result = await layer1.process({
        userStrategy: parsed.userStrategy,
        ...(parsed.confidenceThreshold !== undefined
          ? { confidenceThreshold: parsed.confidenceThreshold }
          : {}),
      });
      return { content: [{ type: "text", text: jsonText(result) }] };
    } catch (e) {
      return toolError(e instanceof Error ? e.message : String(e));
    }
  }

  if (name === "layer2_health") {
    try {
      return { content: [{ type: "text", text: jsonText(await layer2.health()) }] };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return layerOfflineResponse("layer2", resolveLayer2BaseUrl(), "npm run start:l2", message);
    }
  }

  if (name === "layer2_simulate") {
    const parsed = z
      .object({
        agentBundle: z.record(z.string(), z.unknown()),
        forceDeterministic: z.boolean().optional(),
        network: z.string().optional(),
      })
      .parse(args ?? {});
    try {
      const body: Record<string, unknown> = { agentBundle: parsed.agentBundle };
      if (parsed.forceDeterministic) body.forceMode = "deterministic";
      if (parsed.network) body.network = parsed.network;
      const result = await layer2.simulate(body);
      return { content: [{ type: "text", text: jsonText(result) }] };
    } catch (e) {
      return toolError(e instanceof Error ? e.message : String(e));
    }
  }

  if (name === "layer3_health") {
    try {
      return { content: [{ type: "text", text: jsonText(await layer3.health()) }] };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return layerOfflineResponse("layer3", resolveLayer3BaseUrl(), "npm run start:l3", message);
    }
  }

  if (name === "layer3_sign") {
    const parsed = z
      .object({
        layer2Response: z.record(z.string(), z.unknown()),
        chainId: z.number().optional(),
        txValueUsd: z.number().optional(),
      })
      .parse(args ?? {});
    const l2r = parsed.layer2Response as {
      requestId: string;
      readyForSigning: boolean;
      validatedPlan?: Record<string, unknown>;
    };
    const body: Record<string, unknown> = {
      layer2: {
        requestId: l2r.requestId,
        readyForSigning: l2r.readyForSigning,
        ...(l2r.validatedPlan ? { validatedPlan: l2r.validatedPlan } : {}),
      },
      chainId: parsed.chainId ?? Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
    };
    if (parsed.txValueUsd !== undefined) body.txValueUsd = parsed.txValueUsd;
    try {
      const result = await layer3.sign(body);
      return { content: [{ type: "text", text: jsonText(result) }] };
    } catch (e) {
      return toolError(e instanceof Error ? e.message : String(e));
    }
  }

  if (name === "layer4_health") {
    try {
      return { content: [{ type: "text", text: jsonText(await layer4.health()) }] };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return layerOfflineResponse("layer4", resolveLayer4BaseUrl(), "npm run start:l4", message);
    }
  }

  if (name === "layer4_execute") {
    const parsed = z
      .object({
        layer3Response: z.record(z.string(), z.unknown()),
        dryRun: z.boolean().optional(),
        txValueUsd: z.number().optional(),
        mevSandwichRisk: z.enum(["none", "low", "medium", "high"]).optional(),
      })
      .parse(args ?? {});
    const l3r = parsed.layer3Response as { signedBundle?: Record<string, unknown> };
    if (!l3r.signedBundle) {
      return toolError("layer3Response.signedBundle missing");
    }
    const body: Record<string, unknown> = { signedBundle: l3r.signedBundle };
    if (parsed.dryRun !== undefined) body.dryRun = parsed.dryRun;
    if (parsed.txValueUsd !== undefined) body.txValueUsd = parsed.txValueUsd;
    if (parsed.mevSandwichRisk) body.mevSandwichRisk = parsed.mevSandwichRisk;
    try {
      const result = await layer4.execute(body);
      return { content: [{ type: "text", text: jsonText(result) }] };
    } catch (e) {
      return toolError(e instanceof Error ? e.message : String(e));
    }
  }

  return toolError(`Unknown tool: ${name}`);
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
