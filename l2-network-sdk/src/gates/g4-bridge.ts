import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { validateBridgeGate } from "../modules/ccip-bridge.js";
import type { GateResult, L2NetworkRequest } from "../types/index.js";
import type { Address } from "viem";

/** Gate 4: CCIP / CCTP / native bridge (l2-bridge) */
export function runBridgeGate(
  config: L2NetworkGateConfig,
  req: L2NetworkRequest,
  relaxGates: boolean
): GateResult {
  const needsBridge =
    req.intent === "bridge" || req.intent === "withdraw_l1" || Boolean(req.bridge);

  if (!needsBridge) {
    return {
      gateId: "L2-NET-GATE-04",
      passed: true,
      severity: "INFO",
      violations: [],
      metadata: { skipped: true },
      timestamp: Date.now(),
    };
  }

  const result = validateBridgeGate(config.gate4, {
    intent: req.intent,
    bridgeType: req.bridge?.type,
    recipient: req.bridge?.recipient as Address | undefined,
    token: req.bridge?.token as Address | undefined,
    amount: req.bridge?.amount,
    encodedPayload: req.bridge?.encodedPayload,
    slaFastLiquidity: req.slaFastLiquidity,
  });

  return {
    gateId: "L2-NET-GATE-04",
    passed: result.violations.length === 0 || relaxGates,
    severity: "CRITICAL",
    violations: relaxGates ? [] : result.violations,
    metadata: {
      componentId: "l2-bridge",
      router: result.router,
      receiverEncoding: result.receiverEncoding,
      feeToken: result.feeToken,
      ...(relaxGates && result.violations.length
        ? { relaxedViolations: result.violations }
        : {}),
    },
    timestamp: Date.now(),
  };
}
