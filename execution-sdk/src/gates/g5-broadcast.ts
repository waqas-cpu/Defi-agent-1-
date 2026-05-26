import type { GateResult, ExecutionStepReceipt } from "../types/index.js";

export function runBroadcastGate(
  receipts: ExecutionStepReceipt[],
  dryRun: boolean,
  liveMode: boolean
): GateResult {
  const violations: string[] = [];

  for (const r of receipts) {
    if (r.status === "failed") {
      violations.push(`BROADCAST_FAILED: step ${r.stepIndex} ${r.error ?? "unknown"}`);
    }
  }

  if (liveMode && dryRun) {
    violations.push("MODE_CONFLICT: liveMode requested but dryRun active");
  }

  return {
    gateId: "EXEC-GATE-05",
    passed: violations.length === 0,
    severity: "CRITICAL",
    violations,
    metadata: { dryRun, liveMode, count: receipts.length },
    timestamp: Date.now(),
  };
}
