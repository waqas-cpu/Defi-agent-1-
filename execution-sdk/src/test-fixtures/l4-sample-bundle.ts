import type { Layer4Request } from "../types/index.js";
import type { Hex } from "viem";

export function sampleL4Bundle(
  overrides?: Partial<Layer4Request["signedBundle"]>
): Layer4Request["signedBundle"] {
  return {
    version: "l3-v1",
    chainId: 421614,
    readyForExecution: true,
    validatedPlan: {
      version: "l2-v1",
      network: "arbitrum_sepolia",
      steps: [
        {
          stepIndex: 0,
          calldata: "0xdeadbeef" as Hex,
          to: "0x0000000000000000000000000000000000000001",
          value: 0n,
          gasLimit: 300_000n,
        },
      ],
      proofs: {
        g1: `0x${"1".repeat(64)}` as Hex,
        g2: `0x${"2".repeat(64)}` as Hex,
        g3: `0x${"3".repeat(64)}` as Hex,
        g4: `0x${"4".repeat(64)}` as Hex,
        g5: `0x${"5".repeat(64)}` as Hex,
      },
      metadata: { simulatedAt: new Date().toISOString(), simulationMode: "deterministic" },
    },
    dilithium: {
      scheme: "ML-DSA-65",
      value: "abc123",
      txBoundHash: `0x${"f".repeat(64)}` as Hex,
      pubkeyFingerprint: `0x${"e".repeat(64)}` as Hex,
      timestamp: Date.now(),
    },
    proofs: {
      g0: `0x${"a".repeat(64)}` as Hex,
      g1: `0x${"b".repeat(64)}` as Hex,
      g2: `0x${"c".repeat(64)}` as Hex,
      g3: `0x${"d".repeat(64)}` as Hex,
      g4: `0x${"e".repeat(64)}` as Hex,
      g5: `0x${"f".repeat(64)}` as Hex,
      g6: `0x${"0".repeat(64)}` as Hex,
    },
    metadata: {
      signedAt: new Date().toISOString(),
      quantumReadinessScore: 95,
      cryptoSuite: "pq-v1",
    },
    ...overrides,
  };
}

/** Blocking gates that must pass for a successful dry-run execution. */
export const BLOCKING_GATE_IDS = [
  "EXEC-GATE-00",
  "EXEC-GATE-00-ENV",
  "EXEC-GATE-01",
  "EXEC-GATE-02",
  "EXEC-GATE-03",
  "EXEC-GATE-04",
  "EXEC-GATE-05",
] as const;

export function assertBlockingGatesPassed(
  gateResults: { gateId: string; passed: boolean }[]
): void {
  for (const id of BLOCKING_GATE_IDS) {
    const g = gateResults.find((r) => r.gateId === id);
    if (!g?.passed) {
      throw new Error(`Expected ${id} to PASS`);
    }
  }
}
