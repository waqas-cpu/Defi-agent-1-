import { hexToBytes } from "../crypto/encoding.js";
import { bindTxHash, verifyBoundMessage } from "../modules/dilithium-signer.js";
import type { GateResult } from "../types/index.js";
import type { Layer3GateConfig } from "../config/layer3-config.js";
import type { Hex } from "viem";

export interface SafeGuardianContext {
  txValueUsd: number;
  planHash: Hex;
  chainId: number;
  guardianSignatures: Record<string, string>;
  guardianPublicKeys?: Record<string, Uint8Array>;
}

export function runSafeGuardianGate(
  config: Layer3GateConfig["gate5"],
  ctx: SafeGuardianContext
): GateResult {
  const violations: string[] = [];
  const threshold = parseInt(process.env.PQC_SAFE_THRESHOLD || String(config.defaultThreshold), 10);
  const guardians = (process.env.PQC_SAFE_GUARDIANS || "").split(",").map((a) => a.trim().toLowerCase());

  if (ctx.txValueUsd > config.valueThresholdUsd) {
    const sigCount = Object.keys(ctx.guardianSignatures).length;
    if (sigCount < threshold) {
      violations.push(
        `GUARDIAN_INSUFFICIENT: ${sigCount}/${threshold} signatures for $${ctx.txValueUsd} tx`
      );
    }
  }

  const bound = bindTxHash(ctx.planHash, ctx.chainId);
  for (const [addr, sigHex] of Object.entries(ctx.guardianSignatures)) {
    if (!guardians.includes(addr.toLowerCase())) {
      violations.push(`GUARDIAN_UNAUTHORIZED: ${addr} not in Safe guardian registry`);
    }
    const pubKey = ctx.guardianPublicKeys?.[addr];
    if (pubKey) {
      const sig = hexToBytes(sigHex);
      if (!verifyBoundMessage(pubKey, bound, sig)) {
        violations.push(`SIGNATURE_INVALID: Guardian ${addr} failed ML-DSA-65 verification`);
      }
    }
  }

  return {
    gateId: "PQC-GATE-05",
    passed: violations.length === 0,
    severity: "CRITICAL",
    violations,
    metadata: {
      threshold,
      guardianCount: guardians.length,
      signaturesCollected: Object.keys(ctx.guardianSignatures).length,
      txValueUsd: ctx.txValueUsd,
    },
    timestamp: Date.now(),
  };
}
