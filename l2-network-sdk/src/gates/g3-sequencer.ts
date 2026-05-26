import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { checkSequencer } from "../modules/sequencer-interface.js";
import type { GateResult, RoutingDecision } from "../types/index.js";

/** Gate 3: Sequencer interface (l2-seq) */
export async function runSequencerGate(
  config: L2NetworkGateConfig,
  resolved: "zksync" | "arbitrum",
  relaxGates: boolean
): Promise<{ gate: GateResult; routing: RoutingDecision }> {
  if (resolved === "zksync" || relaxGates) {
    const routing: RoutingDecision = {
      primary: resolved,
      componentId: resolved === "zksync" ? "l2-zks" : "l2-arb",
      transport: relaxGates ? "deterministic" : "sequencer_direct",
      sequencerHealthy: true,
    };
    return {
      gate: {
        gateId: "L2-NET-GATE-03",
        passed: true,
        severity: "INFO",
        violations: [],
        metadata: { skipped: resolved === "zksync", relaxGates },
        timestamp: Date.now(),
      },
      routing,
    };
  }

  const health = await checkSequencer();
  const violations: string[] = [];
  if (
    config.gate3.requireDirectSequencerWhenHealthy &&
    health.ok &&
    health.latencyMs > config.gate3.sequencerTimeoutMs
  ) {
    violations.push(
      `SEQ_LATENCY: ${health.latencyMs}ms > ${config.gate3.sequencerTimeoutMs}ms threshold`
    );
  }

  const routing: RoutingDecision = {
    primary: "arbitrum",
    componentId: "l2-seq",
    transport: health.ok ? "sequencer_direct" : "public_rpc",
    sequencerHealthy: health.ok,
  };

  if (!health.ok) {
    violations.push(`SEQ_DEGRADED: ${health.reason ?? "unhealthy"} — will use public RPC`);
  }

  return {
    gate: {
      gateId: "L2-NET-GATE-03",
      passed: violations.filter((v) => !v.startsWith("SEQ_DEGRADED")).length === 0,
      severity: health.ok ? "HIGH" : "WARNING",
      violations,
      metadata: { latencyMs: health.latencyMs, ok: health.ok },
      timestamp: Date.now(),
    },
    routing,
  };
}
