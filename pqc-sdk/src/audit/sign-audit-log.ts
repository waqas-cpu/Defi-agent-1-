import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { Layer3Response } from "../types/index.js";

export interface AuditEntry {
  ts: string;
  requestId: string;
  chainId: number;
  readyForExecution: boolean;
  quantumReadinessScore: number;
  dilithiumFingerprint?: string;
  gateSummary: Array<{ gateId: string; passed: boolean }>;
}

export async function appendSignAudit(
  response: Layer3Response,
  chainId: number
): Promise<void> {
  const path = process.env.PQC_AUDIT_LOG_PATH;
  if (!path) return;

  const entry: AuditEntry = {
    ts: new Date().toISOString(),
    requestId: response.requestId,
    chainId,
    readyForExecution: response.readyForExecution,
    quantumReadinessScore: response.quantumReadinessScore,
    ...(response.signedBundle?.dilithium.pubkeyFingerprint
      ? { dilithiumFingerprint: response.signedBundle.dilithium.pubkeyFingerprint }
      : {}),
    gateSummary: response.gateResults.map((g) => ({
      gateId: g.gateId,
      passed: g.passed,
    })),
  };

  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${JSON.stringify(entry)}\n`, "utf8");
}
