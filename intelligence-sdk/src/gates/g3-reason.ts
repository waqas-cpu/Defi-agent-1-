import { z } from "zod";
import Groq from "groq-sdk";
import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import { Layer1GateError } from "../errors/gate-errors.js";
import type { Layer1GateConfig } from "../config/layer1-config.js";
import type { ActionPlan, ReasoningStep, ToolCallRecord } from "../types/index.js";
import type { ActionSchemaType } from "../schema/action-schema.js";
import type { MarketIntelligenceService } from "../market/market-intelligence.js";
import type { StructuredLogger } from "../logging/structured-logger.js";

const planSchema = z.object({
  version: z.literal("plan-v1"),
  steps: z.array(
    z.object({
      type: z.enum(["swap", "supply", "borrow", "repay", "withdraw", "bridge", "custom"]),
      amount: z.number().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      protocol: z.string().optional(),
      slippage: z.number().optional(),
      estimatedOutput: z.number().optional(),
      chainId: z.number().optional(),
      metadata: z.record(z.unknown()).optional(),
    })
  ),
  summary: z.string().optional(),
});

const finalSchema = z.object({
  confidence: z.number().min(0).max(1),
  actionPlan: planSchema,
  reasoningSummary: z.string().optional(),
});

type PlanStep = z.infer<typeof planSchema>["steps"][number];

/** Map G1 validated intent into G3 plan steps when Groq returns malformed steps. */
function intentToPlanSteps(intent: ActionSchemaType): PlanStep[] {
  return intent.actions.map((a) => ({
    type: a.type,
    from: a.tokenIn,
    to: a.tokenOut,
    amount: Number.parseFloat(a.amountIn),
    protocol: a.protocol,
    slippage: a.slippageBps != null ? a.slippageBps / 10_000 : undefined,
    chainId: a.chainId,
    metadata: a.metadata,
  }));
}

function coercePlanStep(raw: unknown): PlanStep | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t.startsWith("{")) {
      try {
        return coercePlanStep(JSON.parse(t) as unknown);
      } catch {
        return null;
      }
    }
    return null;
  }
  if (typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const type = o.type;
    if (typeof type !== "string") return null;
    const allowed = ["swap", "supply", "borrow", "repay", "withdraw", "bridge", "custom"] as const;
    if (!allowed.includes(type as (typeof allowed)[number])) return null;
    return {
      type: type as PlanStep["type"],
      amount: typeof o.amount === "number" ? o.amount : undefined,
      from: typeof o.from === "string" ? o.from : undefined,
      to: typeof o.to === "string" ? o.to : undefined,
      protocol: typeof o.protocol === "string" ? o.protocol : undefined,
      slippage: typeof o.slippage === "number" ? o.slippage : undefined,
      estimatedOutput: typeof o.estimatedOutput === "number" ? o.estimatedOutput : undefined,
      chainId: typeof o.chainId === "number" ? o.chainId : undefined,
      metadata:
        o.metadata && typeof o.metadata === "object" && !Array.isArray(o.metadata)
          ? (o.metadata as Record<string, unknown>)
          : undefined,
    };
  }
  return null;
}

/** Normalize common Groq JSON mistakes before Zod validation. */
export function normalizeGroqFinalPayload(
  raw: unknown,
  intent: ActionSchemaType
): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = { ...(raw as Record<string, unknown>) };
  const ap = obj.actionPlan;
  if (!ap || typeof ap !== "object") return obj;

  const plan = { ...(ap as Record<string, unknown>) };
  if (plan.version !== "plan-v1") plan.version = "plan-v1";

  const steps = plan.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    plan.steps = intentToPlanSteps(intent);
    obj.actionPlan = plan;
    return obj;
  }

  const coerced = steps.map((s) => coercePlanStep(s));
  if (coerced.every((s): s is PlanStep => s != null)) {
    plan.steps = coerced;
  } else if (steps.some((s) => typeof s === "string")) {
    plan.steps = intentToPlanSteps(intent);
  }

  obj.actionPlan = plan;
  return obj;
}

export interface G3ReasonInput {
  validatedIntent: ActionSchemaType;
  gate2Attestation: `0x${string}`;
  maxSteps?: number;
  confidenceThreshold?: number;
}

export interface G3ReasonOutput {
  actionPlan: ActionPlan;
  reasoningTrace: ReasoningStep[];
  confidence: number;
  approved: boolean;
  gate3Proof: `0x${string}`;
  toolCalls: ToolCallRecord[];
}

const tools: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_liquidity",
      description: "Check pool depth and TVL for a pair like USDC/ETH",
      parameters: {
        type: "object",
        properties: { pool: { type: "string" } },
        required: ["pool"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_price",
      description: "Get aggregated USD price for an asset symbol (ETH, BTC, ...)",
      parameters: {
        type: "object",
        properties: { asset: { type: "string" } },
        required: ["asset"],
      },
    },
  },
];

async function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let to: NodeJS.Timeout;
  const timeout = new Promise<never>((_, rej) => {
    to = setTimeout(() => rej(new Layer1GateError("G3", "G3-TIMEOUT", `${label} exceeded ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(to!);
  }
}

export async function gate3Reason(
  groq: Groq,
  config: Layer1GateConfig["gate3"],
  market: MarketIntelligenceService,
  input: G3ReasonInput,
  logger?: StructuredLogger,
  requestId = "req"
): Promise<G3ReasonOutput> {
  const log = logger?.child(requestId, "groq");
  const maxSteps = input.maxSteps ?? config.maxSteps;
  const reasoningTrace: ReasoningStep[] = [];
  const toolRecords: ToolCallRecord[] = [];

  const runTool = async (name: string, args: Record<string, unknown>) => {
    const t0 = Date.now();
    if (name === "check_liquidity") {
      const pool = String(args.pool ?? "");
      const liq = await withTimeout(
        market.liquidity(pool),
        config.toolTimeoutMs,
        "check_liquidity"
      );
      const durationMs = Date.now() - t0;
      toolRecords.push({ name, arguments: args, result: liq, durationMs });
      return liq;
    }
    if (name === "fetch_price") {
      const asset = String(args.asset ?? "ETH");
      const snap = await withTimeout(
        market.aggregatePrice(asset),
        config.toolTimeoutMs,
        "fetch_price"
      );
      const durationMs = Date.now() - t0;
      toolRecords.push({
        name,
        arguments: args,
        result: { usd: snap.priceUsd, sources: snap.readings },
        durationMs,
      });
      return { usd: snap.priceUsd, sources: snap.readings };
    }
    throw new Error(`Unknown tool ${name}`);
  };

  const model = config.models.reasoning;
  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: `You are a DeFi reasoning agent. Use tools when needed (max ${maxSteps} steps).
When finished, respond with a single JSON object (no markdown) of shape:
{"confidence":0-1,"actionPlan":{"version":"plan-v1","steps":[...]},"reasoningSummary":"..."}
Each entry in actionPlan.steps MUST be a JSON object (never a plain string). Example step:
{"type":"swap","from":"ETH","to":"USDC","amount":0.01,"protocol":"uniswap-v3","slippage":0.005}
Steps must align with the validated intent action tree. Keep slippage estimates realistic.`,
    },
    {
      role: "user",
      content: JSON.stringify({ intent: input.validatedIntent, gate2: input.gate2Attestation }),
    },
  ];

  let steps = 0;
  while (steps < maxSteps) {
    steps += 1;
    const stepStart = Date.now();
    const completion = await groq.chat.completions.create({
      model,
      temperature: 0.2,
      messages,
      tools,
      tool_choice: "auto",
    });
    const msg = completion.choices[0]?.message;
    if (!msg) throw new Layer1GateError("G3", "G3-LOW-CONFIDENCE", "Empty model message");

    if (msg.tool_calls?.length) {
      reasoningTrace.push({
        stepIndex: steps,
        phase: "reasoning",
        thought: msg.content ?? "tool round",
        durationMs: Date.now() - stepStart,
      });
      messages.push(msg);
      for (const tc of msg.tool_calls) {
        const fn = tc.function;
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(fn.arguments || "{}") as Record<string, unknown>;
        } catch {
          args = {};
        }
        const obsStart = Date.now();
        const result = await runTool(fn.name, args);
        reasoningTrace.push({
          stepIndex: steps,
          phase: "observation",
          toolCall: { name: fn.name, arguments: args },
          observation: JSON.stringify(result),
          durationMs: Date.now() - obsStart,
        });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result),
        });
      }
      continue;
    }

    const text = msg.content ?? "";
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      const i = text.indexOf("{");
      const j = text.lastIndexOf("}");
      if (i >= 0 && j > i) parsed = JSON.parse(text.slice(i, j + 1)) as unknown;
      else throw new Layer1GateError("G3", "G3-LOW-CONFIDENCE", "Final JSON parse failed");
    }
    const normalized = normalizeGroqFinalPayload(parsed, input.validatedIntent);
    const fin = finalSchema.safeParse(normalized);
    if (!fin.success) {
      throw new Layer1GateError("G3", "G3-LOW-CONFIDENCE", fin.error.message);
    }
    const confidence = fin.data.confidence;
    const threshold = input.confidenceThreshold ?? config.confidenceThreshold;
    const approved = confidence >= threshold;
    reasoningTrace.push({
      stepIndex: steps,
      phase: "conclusion",
      thought: fin.data.reasoningSummary ?? "done",
      durationMs: Date.now() - stepStart,
    });
    const gate3Proof = hashConcat([
      input.gate2Attestation,
      hashJsonPayload({ confidence, plan: fin.data.actionPlan }),
    ]);
    log?.info("Gate 3 complete", { reasoningSteps: steps }, Date.now() - stepStart);
    return {
      actionPlan: fin.data.actionPlan as ActionPlan,
      reasoningTrace,
      confidence,
      approved,
      gate3Proof,
      toolCalls: toolRecords,
    };
  }

  throw new Layer1GateError("G3", "G3-STEP-EXCEEDED", `ReAct exceeded ${maxSteps} steps`);
}
