import type { L3SignedBundle, SafeTransactionStatus } from "../types/index.js";

export function evaluateSafePath(
  txValueUsd: number,
  thresholdUsd: number,
  bundle: L3SignedBundle
): SafeTransactionStatus {
  const required = txValueUsd > thresholdUsd;
  const safe = bundle.safe;
  const threshold = safe?.threshold ?? parseInt(process.env.PQC_SAFE_THRESHOLD || "2", 10);
  const collected = safe?.signaturesCollected ?? 0;
  const passed = safe?.passed ?? false;

  if (!required) {
    return {
      required: false,
      threshold,
      signaturesCollected: collected,
      passed: true,
      status: "not_required",
    };
  }

  if (!passed || collected < threshold) {
    return {
      required: true,
      threshold,
      signaturesCollected: collected,
      passed: false,
      status: "pending_approvals",
    };
  }

  return {
    required: true,
    threshold,
    signaturesCollected: collected,
    passed: true,
    status: "ready_to_execute",
  };
}
