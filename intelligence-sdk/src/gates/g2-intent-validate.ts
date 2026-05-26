import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertAcyclic, type ActionSchemaType } from "../schema/action-schema.js";
import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import type { G4Snapshot } from "../market/market-intelligence.js";
import type { RiskFlag } from "../types/index.js";

interface ProtocolRegistry {
  protocols: Array<{ id: string; auditCount: number; defaultTvlUsd?: number }>;
}

function loadRegistry(): ProtocolRegistry {
  const dir = dirname(fileURLToPath(import.meta.url));
  const path = join(dir, "..", "..", "protocol-registry.json");
  const raw = readFileSync(path, "utf8");
  return JSON.parse(raw) as ProtocolRegistry;
}

export interface G2ValidationInput {
  intent: ActionSchemaType;
  gate1Hash: `0x${string}`;
  marketContext?: { snapshots?: G4Snapshot[] };
}

export interface G2ValidationOutput {
  validatedIntent: ActionSchemaType;
  minConfidence: number;
  parseRiskFlags: RiskFlag[];
  gate2Attestation: `0x${string}`;
}

export function gate2IntentValidate(input: G2ValidationInput, minConfidence = 0.85): G2ValidationOutput {
  assertAcyclic(input.intent);
  const registry = loadRegistry();
  const allowed = new Map(registry.protocols.map((p) => [p.id, p]));
  const flags: RiskFlag[] = [];

  for (const a of input.intent.actions) {
    const p = allowed.get(a.protocol);
    if (!p) {
      flags.push({
        code: "unknown-protocol",
        message: `Protocol not in registry: ${a.protocol}`,
        severity: "warn",
      });
    }
  }

  const gate2Attestation = hashConcat([input.gate1Hash, hashJsonPayload({ flags, v: 2 })]);

  return {
    validatedIntent: input.intent,
    minConfidence,
    parseRiskFlags: flags,
    gate2Attestation,
  };
}
