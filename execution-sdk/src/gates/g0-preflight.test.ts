import { describe, expect, it } from "vitest";
import { defaultLayer4Config } from "../config/layer4-config.js";
import { gate0Preflight, runL3HandoffGate } from "./g0-preflight.js";
import type { L3SignedBundle } from "../types/index.js";
import type { Hex } from "viem";

function minimalBundle(overrides?: Partial<L3SignedBundle>): L3SignedBundle {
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
          calldata: "0x01" as Hex,
          to: "0x0000000000000000000000000000000000000001",
          value: 0n,
          gasLimit: 100_000n,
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
      value: "sig",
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
      quantumReadinessScore: 90,
      cryptoSuite: "pq-v1",
    },
    ...overrides,
  };
}

describe("EXEC-GATE-00 preflight", () => {
  it("passes valid L3 handoff", () => {
    const g = runL3HandoffGate(minimalBundle());
    expect(g.gateId).toBe("EXEC-GATE-00");
    expect(g.passed).toBe(true);
  });

  it("fails without ML-DSA-65", () => {
    const g = runL3HandoffGate(
      minimalBundle({
        dilithium: {
          scheme: "ML-DSA-65",
          value: "",
          txBoundHash: `0x${"f".repeat(64)}` as Hex,
          pubkeyFingerprint: `0x${"e".repeat(64)}` as Hex,
          timestamp: Date.now(),
        },
      })
    );
    expect(g.passed).toBe(false);
    expect(g.violations.some((v) => v.includes("PQC_MANDATORY"))).toBe(true);
  });

  it("flags invalid EXECUTION_PRIVATE_KEY in env gate", () => {
    const prev = process.env.EXECUTION_PRIVATE_KEY;
    process.env.EXECUTION_PRIVATE_KEY = "0xbad";
    const results = gate0Preflight(defaultLayer4Config, minimalBundle());
    const env = results.find((r) => r.gateId === "EXEC-GATE-00-ENV");
    expect(env?.passed).toBe(false);
    expect(env?.violations.some((v) => v.includes("INVALID_ENV"))).toBe(true);
    process.env.EXECUTION_PRIVATE_KEY = prev;
  });
});
