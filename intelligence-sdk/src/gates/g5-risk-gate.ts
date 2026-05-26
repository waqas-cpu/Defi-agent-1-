import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashJsonPayload } from "../crypto/hash.js";
import type { ActionPlan } from "../types/index.js";
import type { G4Snapshot } from "../market/market-intelligence.js";
import type { RiskViolation } from "../types/index.js";
import type { Layer1GateConfig } from "../config/layer1-config.js";

interface ProtocolRegistry {
  protocols: Array<{ id: string; auditCount: number; defaultTvlUsd?: number }>;
}

function loadRegistry(): ProtocolRegistry {
  const dir = dirname(fileURLToPath(import.meta.url));
  const path = join(dir, "..", "..", "protocol-registry.json");
  const raw = readFileSync(path, "utf8");
  return JSON.parse(raw) as ProtocolRegistry;
}

export interface G5RiskInput {
  actionPlan: ActionPlan;
  marketSnapshot: G4Snapshot[];
  walletState: {
    address: `0x${string}`;
    balances: Record<string, bigint>;
    aaveHealthFactor?: bigint;
  };
  confidence: number;
  confidenceThreshold?: number;
  userProfile?: {
    maxSlippage?: number;
    minTVL?: number;
    healthFactorThreshold?: number;
  };
}

export interface G5RiskOutput {
  status: "PASS" | "FAIL" | "CONDITIONAL";
  violations: RiskViolation[];
  riskSeal: `0x${string}`;
}

export function gate5RiskAssess(
  rules: Layer1GateConfig["gate5"],
  input: G5RiskInput
): G5RiskOutput {
  const violations: RiskViolation[] = [];
  const registry = loadRegistry();
  const protoById = new Map(registry.protocols.map((p) => [p.id, p]));

  const slippageMax = input.userProfile?.maxSlippage ?? rules.slippageMax;
  const minTvl = input.userProfile?.minTVL ?? rules.minTvlUsd;
  const hfMin = input.userProfile?.healthFactorThreshold ?? rules.healthFactorMin;

  for (const step of input.actionPlan.steps) {
    const slip = step.slippage ?? rules.slippageMax * 0.9;
    if (slip > slippageMax) {
      violations.push({
        code: "SLIPPAGE",
        severity: "CRITICAL",
        actual: slip,
        limit: slippageMax,
        message: `Slippage ${(slip * 100).toFixed(3)}% exceeds threshold ${(slippageMax * 100).toFixed(2)}%`,
        suggestion: "Reduce trade size or widen pool; expert override requires justification",
      });
    }

    if (step.protocol) {
      const p = protoById.get(step.protocol);
      const tvl = p?.defaultTvlUsd ?? 0;
      if (tvl < minTvl) {
        violations.push({
          code: "TVL",
          severity: "CRITICAL",
          actual: tvl,
          limit: minTvl,
          message: `Protocol TVL $${tvl} below minimum $${minTvl}`,
        });
      }
      const audits = p?.auditCount ?? 0;
      if (audits < rules.minAudits) {
        violations.push({
          code: "AUDIT",
          severity: "CRITICAL",
          actual: audits,
          limit: rules.minAudits,
          message: `Audit count ${audits} below required ${rules.minAudits}`,
        });
      }
    }
  }

  if (input.walletState.aaveHealthFactor !== undefined) {
    const hf = input.walletState.aaveHealthFactor;
    const hfNum = Number(hf) / 1e18;
    if (hfNum < hfMin) {
      violations.push({
        code: "HEALTH_FACTOR",
        severity: "CRITICAL",
        actual: hf,
        limit: BigInt(Math.floor(hfMin * 1e18)),
        message: `Aave health factor ${hfNum.toFixed(2)} below ${hfMin}`,
      });
    }
  }

  const ethKey = Object.keys(input.walletState.balances).find((k) => k.toUpperCase() === "ETH");
  const hasBalances = Object.keys(input.walletState.balances).length > 0;
  if (
    hasBalances &&
    ethKey &&
    input.actionPlan.steps.some((s) => s.type === "swap" && s.from?.toUpperCase() === "ETH")
  ) {
    const bal = input.walletState.balances[ethKey] ?? 0n;
    const swap = input.actionPlan.steps.find((s) => s.type === "swap");
    const need = swap?.amount ? BigInt(Math.ceil(swap.amount * 1e18)) : 0n;
    const gasBuffer = BigInt(0.02 * 1e18);
    if (bal < need + gasBuffer) {
      violations.push({
        code: "BALANCE",
        severity: "CRITICAL",
        actual: bal,
        limit: need + gasBuffer,
        message: "Insufficient wallet balance for amount + gas buffer",
      });
    }
  }

  if (input.confidence < (input.confidenceThreshold ?? 0.85)) {
    violations.push({
      code: "CONFIDENCE",
      severity: "WARNING",
      actual: input.confidence,
      limit: input.confidenceThreshold ?? 0.85,
      message: `Confidence ${input.confidence.toFixed(2)} below ${(input.confidenceThreshold ?? 0.85).toFixed(2)}`,
    });
  }

  const mevExposureEth = 0.05;
  if (mevExposureEth > rules.mevToleranceEth) {
    violations.push({
      code: "MEV",
      severity: "WARNING",
      actual: mevExposureEth,
      limit: rules.mevToleranceEth,
      message: "Estimated MEV exposure above tolerance (placeholder heuristic)",
    });
  }

  const critical = violations.filter((v) => v.severity === "CRITICAL");
  const status: G5RiskOutput["status"] =
    critical.length > 0 ? "FAIL" : violations.some((v) => v.severity === "WARNING") ? "CONDITIONAL" : "PASS";

  const riskSeal = hashJsonPayload({
    status,
    violations,
    wallet: input.walletState.address,
    snapshots: input.marketSnapshot.map((s) => ({ asset: s.asset, priceUsd: s.priceUsd })),
  });

  return { status, violations, riskSeal };
}
