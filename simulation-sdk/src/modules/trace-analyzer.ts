import type { Hex, PublicClient } from "viem";
import type { Layer2GateConfig } from "../config/layer2-config.js";
import type { ForkContext, SimulationStep, TraceResult } from "../types/index.js";
import { encodeSimulationStep, type EncodedTx } from "./tx-encoder.js";
import { Layer2GateError } from "../errors/gate-errors.js";
import { hashJsonPayload } from "../crypto/hash.js";

export interface G2TraceInput {
  context: ForkContext;
  client: PublicClient | null;
  steps: SimulationStep[];
}

export interface G2TraceOutput {
  results: TraceResult[];
  gate2Hash: Hex;
  allSucceeded: boolean;
}

export class TraceAnalyzer {
  constructor(private readonly config: Layer2GateConfig["gate2"]) {}

  async simulate(input: G2TraceInput): Promise<G2TraceOutput> {
    const results: TraceResult[] = [];

    for (let i = 0; i < input.steps.length; i++) {
      const step = input.steps[i]!;
      const encoded = encodeSimulationStep(input.context, step, i);
      const result = await this.runStep(input.context, input.client, i, step, encoded);
      results.push(result);
    }

    const allSucceeded = results.every((r) => r.success);
    const gate2Hash = hashJsonPayload(results.map((r) => ({ ok: r.success, step: r.stepIndex })));
    return { results, gate2Hash, allSucceeded };
  }

  private async runStep(
    ctx: ForkContext,
    client: PublicClient | null,
    stepIndex: number,
    step: SimulationStep,
    tx: EncodedTx
  ): Promise<TraceResult> {
    const base: TraceResult = {
      stepIndex,
      stepType: step.type,
      success: true,
      calldata: tx.data,
      to: tx.to,
      callTree: [
        { from: ctx.account, to: tx.to, type: "call", gasUsed: 180_000n },
      ],
      stateDiffs: [],
      logs: [],
    };

    if (ctx.mode === "deterministic") {
      return {
        ...base,
        gasUsed: 210_000n,
        stateDiffs: [
          {
            address: ctx.account,
            slot: `0x${"0".repeat(64)}`,
            before: `0x${"0".repeat(64)}`,
            after: `0x${"1".repeat(64)}`,
          },
        ],
      };
    }

    if (!client) {
      return { ...base, success: false, revertReason: "No RPC client" };
    }

    try {
      const gas = await client.estimateGas({
        account: ctx.account,
        to: tx.to,
        data: tx.data,
        value: tx.value,
        ...(ctx.forkBlockNumber !== undefined ? { blockNumber: ctx.forkBlockNumber } : {}),
      });

      await client.call({
        account: ctx.account,
        to: tx.to,
        data: tx.data,
        value: tx.value,
        ...(ctx.forkBlockNumber !== undefined ? { blockNumber: ctx.forkBlockNumber } : {}),
      });

      return { ...base, gasUsed: gas };
    } catch (e) {
      const reason = decodeRevert(e);
      return {
        ...base,
        success: false,
        gasUsed: 0n,
        revertReason: reason.slice(0, this.config.maxRevertReasonLen),
      };
    }
  }
}

function decodeRevert(e: unknown): string {
  if (e && typeof e === "object" && "shortMessage" in e) {
    return String((e as { shortMessage: string }).shortMessage);
  }
  if (e instanceof Error) return e.message;
  return String(e);
}
