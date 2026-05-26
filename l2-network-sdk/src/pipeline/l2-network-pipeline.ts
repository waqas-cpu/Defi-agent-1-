import { randomUUID } from "node:crypto";
import { auditL2NetworkPlan, writeAuditLog } from "../audit/audit-log.js";
import { hashJsonPayload } from "../crypto/hash.js";
import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import {
  assertProductionLiveConfig,
  isLiveMode,
  resolveDryRun,
  resolveL2NetworkConfig,
  shouldRelaxGates,
} from "../config/resolve-config.js";
import { runEnvGate } from "../gates/g0-env.js";
import { runZkSyncGate } from "../gates/g1-zksync.js";
import { runArbitrumGate } from "../gates/g2-arbitrum.js";
import { runSequencerGate } from "../gates/g3-sequencer.js";
import { runBridgeGate } from "../gates/g4-bridge.js";
import { gate5Orchestrate } from "../gates/g5-orchestrate.js";
import { resolveExecutionTarget } from "../routing/resolve-target.js";
import { safeParseL2NetworkRequest } from "../validation/request-schema.js";
import type {
  GateResult,
  L2NetworkRequest,
  L2NetworkResponse,
  L2NetworkSubsystemId,
  SubsystemMetrics,
} from "../types/index.js";
import type { Hex } from "viem";

const BLOCKING_GATES = new Set([
  "L2-NET-GATE-00",
  "L2-NET-GATE-01",
  "L2-NET-GATE-02",
  "L2-NET-GATE-03",
  "L2-NET-GATE-04",
]);

export interface L2NetworkPipelineOptions {
  config?: Partial<L2NetworkGateConfig>;
}

export class L2NetworkPipeline {
  private readonly config: ReturnType<typeof resolveL2NetworkConfig>;

  constructor(opts: L2NetworkPipelineOptions = {}) {
    this.config = resolveL2NetworkConfig(opts.config);
  }

  async plan(raw: unknown): Promise<L2NetworkResponse> {
    const requestId = randomUUID();
    const started = Date.now();
    const live = isLiveMode();

    try {
      assertProductionLiveConfig();
    } catch (e) {
      return this.failEarly(requestId, started, (e as Error).message, live);
    }

    const parsed = safeParseL2NetworkRequest(raw);
    if (!parsed.success) {
      return this.failEarly(
        requestId,
        started,
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        live,
        "REQUEST_INVALID"
      );
    }

    const req = parsed.data as L2NetworkRequest;
    const dryRun = resolveDryRun(req.dryRun);
    const relaxGates = shouldRelaxGates(dryRun);
    req.dryRun = dryRun;

    const gateResults: GateResult[] = [];
    const errors: NonNullable<L2NetworkResponse["errors"]> = [];
    const subsystemMetrics: Record<L2NetworkSubsystemId, SubsystemMetrics> = {
      zksync: { durationMs: 0, status: "healthy" },
      arbitrum: { durationMs: 0, status: "healthy" },
      sequencer: { durationMs: 0, status: "healthy" },
      bridge: { durationMs: 0, status: "healthy" },
    };

    try {
      const resolved = resolveExecutionTarget(req);

      const g0 = runEnvGate(this.config);
      gateResults.push(g0);

      const t1 = Date.now();
      const g1 = runZkSyncGate(this.config, req, resolved, relaxGates);
      gateResults.push(g1);
      subsystemMetrics.zksync = {
        durationMs: Date.now() - t1,
        status: g1.passed ? "healthy" : "degraded",
      };

      const t2 = Date.now();
      const g2 = runArbitrumGate(this.config, req, resolved, relaxGates);
      gateResults.push(g2);
      subsystemMetrics.arbitrum = {
        durationMs: Date.now() - t2,
        status: g2.passed ? "healthy" : "degraded",
      };

      const t3 = Date.now();
      const { gate: g3, routing } = await runSequencerGate(
        this.config,
        resolved,
        relaxGates
      );
      gateResults.push(g3);
      subsystemMetrics.sequencer = {
        durationMs: Date.now() - t3,
        status: g3.passed ? "healthy" : "degraded",
      };

      const t4 = Date.now();
      const g4 = runBridgeGate(this.config, req, relaxGates);
      gateResults.push(g4);
      subsystemMetrics.bridge = {
        durationMs: Date.now() - t4,
        status: g4.passed ? "healthy" : "degraded",
      };

      const gateHashes = {
        g0: hashJsonPayload(g0) as Hex,
        g1: hashJsonPayload(g1) as Hex,
        g2: hashJsonPayload(g2) as Hex,
        g3: hashJsonPayload(g3) as Hex,
        g4: hashJsonPayload(g4) as Hex,
      };

      const overallPassed = gateResults
        .filter((g) => BLOCKING_GATES.has(g.gateId))
        .every((g) => g.passed);

      const { networkPlan } = gate5Orchestrate({
        req,
        resolved,
        routing,
        gateResults,
        gateHashes,
        dryRun,
        live,
      });

      if (!overallPassed) {
        for (const g of gateResults.filter((r) => !r.passed)) {
          for (const v of g.violations) {
            errors.push({ code: "GATE_VIOLATION", message: v, gate: g.gateId });
          }
        }
      }

      const response: L2NetworkResponse = {
        requestId,
        overallPassed,
        readyForExecution: overallPassed,
        dryRun,
        live,
        gateResults,
        routing,
        subsystemMetrics,
        ...(overallPassed ? { networkPlan } : {}),
        ...(errors.length ? { errors } : {}),
        totalDurationMs: Date.now() - started,
      };

      writeAuditLog(auditL2NetworkPlan(response, live));
      return response;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push({ code: "L2_NETWORK_PIPELINE", message });
      const response: L2NetworkResponse = {
        requestId,
        overallPassed: false,
        readyForExecution: false,
        dryRun,
        live,
        gateResults,
        errors,
        subsystemMetrics,
        totalDurationMs: Date.now() - started,
      };
      writeAuditLog(auditL2NetworkPlan(response, live));
      return response;
    }
  }

  private failEarly(
    requestId: string,
    started: number,
    message: string,
    live: boolean,
    code = "L2_NETWORK_PIPELINE"
  ): L2NetworkResponse {
    const response: L2NetworkResponse = {
      requestId,
      overallPassed: false,
      readyForExecution: false,
      dryRun: resolveDryRun(),
      live,
      gateResults: [],
      errors: [{ code, message }],
      totalDurationMs: Date.now() - started,
    };
    writeAuditLog({ ...auditL2NetworkPlan(response, live), event: "plan_rejected" });
    return response;
  }
}
