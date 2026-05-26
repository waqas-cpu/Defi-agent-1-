import type { L2NetworkResponse } from "../types/index.js";

export interface AuditEntry {
  requestId: string;
  event: "plan_complete" | "plan_failed" | "plan_rejected";
  dryRun: boolean;
  live: boolean;
  overallPassed: boolean;
  resolvedChain?: string;
  gateSummary: string;
  durationMs: number;
}

export function summarizeGates(gateResults: L2NetworkResponse["gateResults"]): string {
  return gateResults
    .map((g) => `${g.gateId}:${g.passed ? "ok" : "fail"}`)
    .join(" ");
}

export function auditL2NetworkPlan(res: L2NetworkResponse, live: boolean): AuditEntry {
  return {
    requestId: res.requestId,
    event: res.overallPassed ? "plan_complete" : "plan_failed",
    dryRun: res.dryRun,
    live,
    overallPassed: res.overallPassed,
    resolvedChain: res.networkPlan?.resolvedChain,
    gateSummary: summarizeGates(res.gateResults),
    durationMs: res.totalDurationMs,
  };
}

export function writeAuditLog(entry: AuditEntry): void {
  if (process.env.L2_NETWORK_AUDIT !== "1" && !entry.live) return;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    layer: "l2-network",
    ...entry,
  });
  console.log(line);
}
