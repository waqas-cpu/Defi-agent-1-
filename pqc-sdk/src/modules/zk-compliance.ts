import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sha3_256 } from "@noble/hashes/sha3";
import { hashJsonPayload } from "../crypto/hash.js";
import type { ZKComplianceProof } from "../types/index.js";
import type { Hex } from "viem";

const __dir = dirname(fileURLToPath(import.meta.url));

export interface ComplianceInputs {
  positionSize: bigint;
  riskThreshold: bigint;
  maxSlippageBps: bigint;
}

function mockComplianceHash(inputs: ComplianceInputs): Hex {
  const payload = {
    positionSize: inputs.positionSize.toString(),
    riskThreshold: inputs.riskThreshold.toString(),
    maxSlippageBps: inputs.maxSlippageBps.toString(),
  };
  return hashJsonPayload(payload);
}

export async function loadCircuitSource(): Promise<string> {
  const path = join(__dir, "../../circuits/strategy_compliance.nr");
  return readFile(path, "utf8");
}

export function evaluateCompliance(inputs: ComplianceInputs): {
  compliant: boolean;
  complianceHash: Hex;
  violations: string[];
} {
  const violations: string[] = [];
  if (inputs.positionSize > inputs.riskThreshold) {
    violations.push("position_size exceeds risk_threshold");
  }
  if (inputs.maxSlippageBps > 50n) {
    violations.push("max_slippage_bps exceeds 50 bps");
  }
  const complianceHash = mockComplianceHash(inputs);
  return { compliant: violations.length === 0, complianceHash, violations };
}

export async function generateRemoteProof(
  inputs: ComplianceInputs,
  proverUrl: string
): Promise<ZKComplianceProof> {
  const { compliant, complianceHash } = evaluateCompliance(inputs);
  const circuitSource = await loadCircuitSource();
  const res = await fetch(`${proverUrl.replace(/\/$/, "")}/prove`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      circuit: "strategy_compliance",
      privateInputs: {
        position_size: inputs.positionSize.toString(),
        risk_threshold: inputs.riskThreshold.toString(),
        max_slippage_bps: inputs.maxSlippageBps.toString(),
      },
      publicInputs: { compliance_hash: complianceHash },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`ZK_PROVER_HTTP_${res.status}`);
  }
  const body = (await res.json()) as { proof?: string; publicInputs?: string[] };
  if (!body.proof) throw new Error("ZK_PROVER_INVALID_RESPONSE");
  return {
    mode: "noir",
    circuitHash: hashJsonPayload(circuitSource.slice(0, 512)),
    proof: body.proof,
    publicInputs: body.publicInputs ?? [complianceHash],
    compliant,
  };
}

export async function generateComplianceProof(
  inputs: ComplianceInputs,
  mockZk: boolean
): Promise<ZKComplianceProof> {
  const proverUrl = process.env.PQC_ZK_PROVER_URL?.trim();
  if (proverUrl && !mockZk) {
    try {
      return await generateRemoteProof(inputs, proverUrl);
    } catch (e) {
      if (process.env.PQC_ALLOW_MOCK_ZK !== "1") throw e;
    }
  }
  return generateMockProof(inputs);
}

export async function generateMockProof(
  inputs: ComplianceInputs
): Promise<ZKComplianceProof> {
  const circuitSource = await loadCircuitSource();
  if (!circuitSource.includes("fn main(")) {
    throw new Error("CIRCUIT_SYNTAX: Missing main entry point in Noir circuit");
  }
  const { compliant, complianceHash } = evaluateCompliance(inputs);
  const witness = sha3_256(
    new TextEncoder().encode(
      JSON.stringify({
        positionSize: inputs.positionSize.toString(),
        riskThreshold: inputs.riskThreshold.toString(),
        maxSlippageBps: inputs.maxSlippageBps.toString(),
        complianceHash,
      })
    )
  );
  return {
    mode: "mock",
    circuitHash: hashJsonPayload(circuitSource.slice(0, 512)),
    proof: Buffer.from(witness).toString("hex"),
    publicInputs: [complianceHash],
    compliant,
  };
}
