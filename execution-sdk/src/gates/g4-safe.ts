import type { GateResult, SafeTransactionStatus } from "../types/index.js";

export function runSafeRelayGate(status: SafeTransactionStatus): GateResult {
  const violations: string[] = [];

  if (status.required && !status.passed) {
    violations.push(
      `SAFE_PENDING: ${status.signaturesCollected}/${status.threshold} guardian approvals`
    );
  }

  return {
    gateId: "EXEC-GATE-04",
    passed: violations.length === 0,
    severity: status.required ? "CRITICAL" : "INFO",
    violations,
    metadata: { ...status },
    timestamp: Date.now(),
  };
}
