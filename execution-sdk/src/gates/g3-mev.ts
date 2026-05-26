import type { GateResult, RoutingDecision } from "../types/index.js";

export function runMevRelayGate(routes: RoutingDecision[]): GateResult {
  const violations: string[] = [];

  for (const r of routes) {
    if (r.privateRequired && r.route === "public_rpc") {
      violations.push(
        `MEV_PUBLIC_BLOCKED: step ${r.stepIndex} must use private channel`
      );
    }
  }

  return {
    gateId: "EXEC-GATE-03",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    metadata: { routes: routes.map((r) => ({ step: r.stepIndex, route: r.route })) },
    timestamp: Date.now(),
  };
}
