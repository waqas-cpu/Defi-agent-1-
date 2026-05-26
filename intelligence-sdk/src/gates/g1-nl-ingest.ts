import Groq from "groq-sdk";
import { z } from "zod";
import { actionTreeSchema, type ActionSchemaType } from "../schema/action-schema.js";
import { hashJsonPayload } from "../crypto/hash.js";
import { Layer1GateError } from "../errors/gate-errors.js";
import { sanitizeStrategyText } from "../sanitize/prompt-sanitize.js";
import type { Layer1GateConfig } from "../config/layer1-config.js";
import type { StructuredLogger } from "../logging/structured-logger.js";

const g1InputSchema = z.object({
  strategyText: z.string().min(10).max(8000),
  timestamp: z.string(),
  ideContext: z
    .object({
      workspaceRoot: z.string(),
      activeFile: z.string().optional(),
      lineRange: z.tuple([z.number(), z.number()]).optional(),
    })
    .optional(),
  actorId: z.string().min(1),
  assetScope: z.array(z.string().regex(/^0x[a-fA-F0-9]{40}$/)).optional(),
  slippageTolerance: z.number().min(0.001).max(0.05).optional(),
});

export type G1NLInput = z.infer<typeof g1InputSchema>;

export interface G1NLOutput {
  intent: ActionSchemaType;
  model: string;
  latencyMs: number;
  tokenUsage: { prompt: number; completion: number };
  gate1Hash: `0x${string}`;
}

const STRATEGY_SCHEMA_PROMPT = `You are a DeFi strategy parser for an IDE. Output ONLY valid JSON matching this shape:
{
  "version": "action-tree-v1",
  "rootActionId": string,
  "actions": [{
    "id": string,
    "type": "swap"|"supply"|"borrow"|"repay"|"withdraw"|"bridge"|"custom",
    "protocol": string (e.g. uniswap-v3, aave-v3),
    "tokenIn": string symbol or address,
    "tokenOut": string optional,
    "amountIn": string decimal as string,
    "dependsOn": string[] (DAG, default []),
    "chainId": number optional,
    "slippageBps": number optional 1-500
  }],
  "conditions": [{ "metric":"price"|"health_factor"|"time", "operator": ">"|">="|"<"|"<="|"==", "value": number, "asset": string optional }],
  "narrative": string optional
}
Rules: infer reasonable ids; use dependsOn for sequencing; never create cycles.`;

function repairJsonAttempt(raw: string): unknown {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  }
  return JSON.parse(trimmed) as unknown;
}

export async function gate1NlIngest(
  groq: Groq,
  config: Layer1GateConfig["gate1"],
  input: G1NLInput,
  logger?: StructuredLogger,
  requestId = "req"
): Promise<G1NLOutput> {
  const log = logger?.child(requestId, "nlp");
  const parsedInput = g1InputSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new Layer1GateError("G1", "G1-003", `Invalid G1 input: ${parsedInput.error.message}`);
  }
  const body = parsedInput.data;
  if (config.promptInjectionGuard) {
    const s = sanitizeStrategyText(body.strategyText);
    if (s.blocked) {
      log?.warn("Prompt injection pattern blocked", { userStrategy: body.strategyText });
      throw new Layer1GateError("G1", "G1-001", "Prompt injection detected");
    }
  }

  const started = Date.now();
  let content = "";
  let usage = { prompt: 0, completion: 0 };

  try {
    const completion = await groq.chat.completions.create({
      model: config.model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: STRATEGY_SCHEMA_PROMPT },
        { role: "user", content: body.strategyText },
      ],
    });
    content = completion.choices[0]?.message?.content ?? "";
    usage = {
      prompt: completion.usage?.prompt_tokens ?? 0,
      completion: completion.usage?.completion_tokens ?? 0,
    };
  } catch (e) {
    log?.error("Groq completion failed", e, { userStrategy: body.strategyText });
    throw new Layer1GateError("G1", "G1-002", "LLM request failed", { cause: e });
  }

  let json: unknown;
  try {
    json = JSON.parse(content) as unknown;
  } catch {
    try {
      json = repairJsonAttempt(content);
    } catch (e) {
      throw new Layer1GateError("G1", "G1-002", "JSON parse failure", { cause: e });
    }
  }

  const tree = actionTreeSchema.safeParse(json);
  if (!tree.success) {
    log?.warn("Zod schema violation", { parsedIntent: json });
    throw new Layer1GateError("G1", "G1-003", `Zod schema violation: ${tree.error.message}`);
  }

  if (body.assetScope?.length) {
    const scope = new Set(body.assetScope.map((a) => a.toLowerCase()));
    for (const a of tree.data.actions) {
      const t = a.tokenIn;
      if (t.startsWith("0x") && !scope.has(t.toLowerCase())) {
        throw new Layer1GateError("G1", "G1-004", `Asset out of scope: ${t}`);
      }
    }
  }

  const gate1Hash = hashJsonPayload(tree.data);
  const latencyMs = Date.now() - started;
  log?.info("Gate 1 complete", { parsedIntent: tree.data }, latencyMs);

  return {
    intent: tree.data,
    model: config.model,
    latencyMs,
    tokenUsage: usage,
    gate1Hash,
  };
}
