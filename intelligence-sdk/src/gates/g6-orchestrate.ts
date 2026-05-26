import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import type {
  ActionPlan,
  AgentBundle,
  ExecutionPreview,
  ReasoningStep,
} from "../types/index.js";
import type { ActionSchemaType } from "../schema/action-schema.js";

export interface G6OrchestrationInput {
  gate1Hash: `0x${string}`;
  gate2Attestation: `0x${string}`;
  gate3Proof: `0x${string}`;
  riskSeal: `0x${string}`;
  actionPlan: ActionPlan;
  reasoningTrace: ReasoningStep[];
  intent: ActionSchemaType;
  actorId: string;
  ideSession: string;
  chainId: number;
  includeReasoningTrace: boolean;
  confidence: number;
}

export interface G6OrchestrationOutput {
  agentBundle: AgentBundle;
  executionPreview: ExecutionPreview;
  finalizedAt: string;
  bundleHash: `0x${string}`;
}

export function gate6Orchestrate(input: G6OrchestrationInput): G6OrchestrationOutput {
  const finalizedAt = new Date().toISOString();
  const agentBundle: AgentBundle = {
    version: "l1-v1",
    intent: input.intent,
    plan: input.actionPlan,
    proofs: {
      g1: input.gate1Hash,
      g2: input.gate2Attestation,
      g3: input.gate3Proof,
      g5: input.riskSeal,
    },
    metadata: {
      actorId: input.actorId,
      ideSession: input.ideSession,
      chainId: input.chainId,
      timestamp: finalizedAt,
    },
    ...(input.includeReasoningTrace ? { reasoningTrace: input.reasoningTrace } : {}),
  };

  const bundleHash = hashConcat([
    input.gate1Hash,
    input.gate2Attestation,
    input.gate3Proof,
    input.riskSeal,
    hashJsonPayload(input.actionPlan),
  ]);

  const executionPreview: ExecutionPreview = {
    title: "Layer 1 execution preview",
    steps: input.actionPlan.steps.map(
      (s, i) =>
        `${i + 1}. ${s.type}${s.from ? ` ${s.from}` : ""}${s.to ? ` → ${s.to}` : ""}${s.amount != null ? ` amount ${s.amount}` : ""}`
    ),
    riskSummary: "Risk gate passed — see violations array in Layer 2 handoff if conditional.",
    confidence: input.confidence,
  };

  return { agentBundle, executionPreview, finalizedAt, bundleHash };
}
