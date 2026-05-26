import { randomUUID } from "node:crypto";
import * as backend from "../clients/backend.js";
import type {
  AgentRunRequest,
  AgentRunResponse,
  StackHealthResponse,
  StageName,
  StageStatus,
} from "../types/api.js";

function stageOrder(stopAfter?: StageName): StageName[] {
  const all: StageName[] = ["l1", "l2", "l3", "l4"];
  if (!stopAfter) return all;
  const idx = all.indexOf(stopAfter);
  return idx < 0 ? all : all.slice(0, idx + 1);
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function runAgentPipeline(req: AgentRunRequest): Promise<AgentRunResponse> {
  const started = Date.now();
  const requestId = randomUUID();
  const chainId = req.chainId ?? Number(process.env.DEFAULT_CHAIN_ID ?? 421614);
  const network = req.network ?? process.env.DEFAULT_L2_NETWORK ?? "arbitrum_sepolia";
  const confidenceThreshold = req.confidenceThreshold ?? Number(process.env.E2E_CONFIDENCE_THRESHOLD ?? 0.75);
  const txValueUsd = req.txValueUsd ?? 100;
  const dryRun = req.dryRun !== false;
  const steps = stageOrder(req.stopAfter);

  const stages: AgentRunResponse["stages"] = {
    l1: { ok: false } satisfies StageStatus,
    l2: { ok: false } satisfies StageStatus,
    l3: { ok: false } satisfies StageStatus,
    l4: { ok: false } satisfies StageStatus,
  };
  const artifacts: AgentRunResponse["artifacts"] = {};
  const errors: AgentRunResponse["errors"] = [];

  const finish = (status: AgentRunResponse["status"]): AgentRunResponse => ({
    requestId,
    status,
    durationMs: Date.now() - started,
    stages,
    artifacts,
    errors,
  });

  if (steps.includes("l1")) {
    try {
      const l1 = (await backend.layer1.postAction({
        userStrategy: req.userStrategy,
        confidenceThreshold,
        chainId,
        context: { userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 } },
      })) as { agentBundle?: unknown; readyForSimulation?: boolean; errors?: unknown };

      artifacts.layer1 = l1;
      const bundle = l1.agentBundle as Record<string, unknown> | undefined;
      if (!bundle || !l1.readyForSimulation) {
        stages.l1 = { ok: false, detail: "no agentBundle" };
        errors.push({ stage: "l1", message: JSON.stringify(l1.errors ?? "L1 halted") });
        return finish("failed");
      }
      stages.l1 = { ok: true, detail: "agentBundle ready" };
    } catch (e) {
      errors.push({ stage: "l1", message: errMsg(e) });
      return finish("failed");
    }
  }

  if (steps.includes("l2")) {
    try {
      const l1 = artifacts.layer1 as { agentBundle: Record<string, unknown> };
      const bundle = {
        ...l1.agentBundle,
        metadata: {
          ...(l1.agentBundle.metadata as Record<string, unknown>),
          chainId,
        },
      };
      const body: Record<string, unknown> = { agentBundle: bundle, network };
      if (req.forceDeterministic) body.forceMode = "deterministic";

      const l2 = (await backend.layer2.postAction(body)) as {
        validatedPlan?: unknown;
        readyForSigning?: boolean;
        mevReport?: { sandwichRisk?: string };
        requestId?: string;
        errors?: unknown;
      };

      artifacts.layer2 = l2;
      if (!l2.validatedPlan || !l2.readyForSigning) {
        stages.l2 = { ok: false, detail: "simulation blocked" };
        errors.push({ stage: "l2", message: JSON.stringify(l2.errors ?? "L2 halted") });
        return finish(steps.length === 2 ? "failed" : "partial");
      }
      stages.l2 = { ok: true, detail: "validatedPlan ready" };
    } catch (e) {
      errors.push({ stage: "l2", message: errMsg(e) });
      return finish("partial");
    }
  }

  if (steps.includes("l3")) {
    try {
      const l2 = artifacts.layer2 as {
        requestId: string;
        readyForSigning: boolean;
        validatedPlan: unknown;
      };
      const l3 = (await backend.layer3.postAction({
        layer2: {
          requestId: l2.requestId,
          readyForSigning: l2.readyForSigning,
          validatedPlan: l2.validatedPlan,
        },
        chainId,
        txValueUsd,
        complianceInputs: {
          positionSize: "1000n",
          riskThreshold: "5000n",
          maxSlippageBps: "30n",
        },
      })) as { signedBundle?: unknown; readyForExecution?: boolean; errors?: unknown };

      artifacts.layer3 = l3;
      if (!l3.signedBundle || !l3.readyForExecution) {
        stages.l3 = { ok: false, detail: "signing blocked" };
        errors.push({ stage: "l3", message: JSON.stringify(l3.errors ?? "L3 halted") });
        return finish("partial");
      }
      stages.l3 = { ok: true, detail: "signedBundle ready" };
    } catch (e) {
      errors.push({ stage: "l3", message: errMsg(e) });
      return finish("partial");
    }
  }

  if (steps.includes("l4")) {
    try {
      const l3 = artifacts.layer3 as { signedBundle: unknown };
      const l2 = artifacts.layer2 as { mevReport?: { sandwichRisk?: string } };
      const l4 = (await backend.layer4.postAction({
        signedBundle: l3.signedBundle,
        dryRun,
        txValueUsd,
        ...(l2.mevReport?.sandwichRisk ? { mevSandwichRisk: l2.mevReport.sandwichRisk } : {}),
      })) as { executed?: boolean; dryRun?: boolean; errors?: unknown };

      artifacts.layer4 = l4;
      if (!l4.executed) {
        stages.l4 = { ok: false, detail: "execution blocked" };
        errors.push({ stage: "l4", message: JSON.stringify(l4.errors ?? "L4 halted") });
        return finish("partial");
      }
      stages.l4 = { ok: true, detail: dryRun ? "dry-run executed" : "executed" };
    } catch (e) {
      errors.push({ stage: "l4", message: errMsg(e) });
      return finish("partial");
    }
  }

  const allOk = stages.l1.ok && (!steps.includes("l2") || stages.l2.ok) && (!steps.includes("l3") || stages.l3.ok) && (!steps.includes("l4") || stages.l4.ok);
  return finish(allOk ? "completed" : "partial");
}

export async function checkStackHealth(): Promise<StackHealthResponse> {
  const endpoints = backend.backendEndpoints();
  const backends: StackHealthResponse["backends"] = {};
  let okCount = 0;

  for (const [key, client] of [
    ["layer1", backend.layer1],
    ["layer2", backend.layer2],
    ["layer3", backend.layer3],
    ["layer4", backend.layer4],
    ["l2Network", backend.l2Network],
  ] as const) {
    try {
      await client.health(8_000);
      backends[key] = { ok: true, endpoint: client.endpoint };
      okCount += 1;
    } catch (e) {
      backends[key] = { ok: false, endpoint: client.endpoint, error: errMsg(e) };
    }
  }

  const required = 4;
  const status =
    okCount >= required ? "ok" : okCount > 0 ? "degraded" : "offline";

  return {
    status,
    gateway: {
      port: Number(process.env.API_GATEWAY_PORT ?? 8800),
      version: "1.0.0",
    },
    backends,
  };
}
