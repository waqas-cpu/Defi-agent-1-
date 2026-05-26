import type { GateResult, L2NetworkResponse } from "../types/index.js";

/** Blocking gates per l2_network_layer_gates.md (00–04) before G5 orchestration. */
export const BLOCKING_GATE_IDS = [
  "L2-NET-GATE-00",
  "L2-NET-GATE-01",
  "L2-NET-GATE-02",
  "L2-NET-GATE-03",
  "L2-NET-GATE-04",
] as const;

export function assertBlockingGatesPassed(gateResults: GateResult[]): void {
  for (const id of BLOCKING_GATE_IDS) {
    const g = gateResults.find((r) => r.gateId === id);
    if (!g) throw new Error(`Missing gate ${id}`);
    if (!g.passed) {
      throw new Error(`${id} FAIL: ${g.violations.join("; ")}`);
    }
  }
}

export function assertSuccessfulPlan(res: L2NetworkResponse): void {
  if (!res.overallPassed) {
    const detail = res.errors?.map((e) => e.message).join("; ") ?? "unknown";
    throw new Error(`overallPassed=false: ${detail}`);
  }
  if (!res.readyForExecution) throw new Error("readyForExecution expected true");
  if (res.networkPlan?.version !== "l2-net-v1") {
    throw new Error(`expected l2-net-v1, got ${res.networkPlan?.version}`);
  }
  if (!res.networkPlan.proofs.g5?.match(/^0x[a-fA-F0-9]{64}$/)) {
    throw new Error("missing L2-NET-GATE-05 proof (g5 hash)");
  }
  assertBlockingGatesPassed(res.gateResults);
}
