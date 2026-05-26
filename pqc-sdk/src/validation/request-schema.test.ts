import { describe, expect, it } from "vitest";
import { parseLayer3Request } from "./request-schema.js";

describe("parseLayer3Request", () => {
  it("accepts valid l2-v1 handoff", () => {
    const req = parseLayer3Request({
      layer2: {
        requestId: "r1",
        readyForSigning: true,
        validatedPlan: {
          version: "l2-v1",
          network: "arbitrum_sepolia",
          steps: [
            {
              stepIndex: 0,
              calldata: "0xab",
              to: "0x0000000000000000000000000000000000000001",
              value: "0",
              gasLimit: "300000",
            },
          ],
          proofs: {
            g1: `0x${"1".repeat(64)}`,
            g2: `0x${"2".repeat(64)}`,
            g3: `0x${"3".repeat(64)}`,
            g4: `0x${"4".repeat(64)}`,
            g5: `0x${"5".repeat(64)}`,
          },
          l1BundleProofs: { g1: `0x${"a".repeat(64)}` },
          metadata: { simulatedAt: new Date().toISOString(), simulationMode: "deterministic" },
        },
      },
      chainId: 421614,
    });
    expect(req.chainId).toBe(421614);
  });

  it("rejects invalid plan version", () => {
    expect(() =>
      parseLayer3Request({
        layer2: {
          requestId: "r1",
          readyForSigning: true,
          validatedPlan: { version: "l2-v0", network: "x", steps: [], proofs: {}, metadata: {} },
        },
        chainId: 1,
      })
    ).toThrow();
  });
});
