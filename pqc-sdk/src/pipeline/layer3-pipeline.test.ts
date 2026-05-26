import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Layer3Pipeline } from "./layer3-pipeline.js";
import type { Layer3Request, L2ValidatedPlan } from "../types/index.js";
import type { Hex } from "viem";

const samplePlan: L2ValidatedPlan = {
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
    g1: "0x1111111111111111111111111111111111111111111111111111111111111111",
    g2: "0x2222222222222222222222222222222222222222222222222222222222222222",
    g3: "0x3333333333333333333333333333333333333333333333333333333333333333",
    g4: "0x4444444444444444444444444444444444444444444444444444444444444444",
    g5: "0x5555555555555555555555555555555555555555555555555555555555555555",
  },
  l1BundleProofs: { g1: `0x${"a".repeat(64)}` as Hex },
  metadata: { simulatedAt: new Date().toISOString(), simulationMode: "deterministic" },
};

let tempDir = "";

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "pqc-keystore-"));
  process.env.PQC_KEYSTORE_PATH = join(tempDir, "keys.enc.json");
  process.env.PQC_ALLOW_EPHEMERAL_KEYSTORE = "1";
  process.env.PQC_FAST_MODE = "1";
});

afterEach(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

describe("Layer3Pipeline", () => {
  it("signs L2 validated plan and returns l3-v1 bundle", async () => {
    const pipeline = new Layer3Pipeline({ config: { skipSphincsAttestation: true } });
    const req: Layer3Request = {
      layer2: {
        requestId: "l2-test",
        readyForSigning: true,
        validatedPlan: samplePlan,
      },
      chainId: 421614,
      txValueUsd: 100,
    };
    const res = await pipeline.sign(req);
    expect(res.overallPassed).toBe(true);
    expect(res.readyForExecution).toBe(true);
    expect(res.signedBundle?.version).toBe("l3-v1");
    expect(res.signedBundle?.dilithium.scheme).toBe("ML-DSA-65");
    expect(res.quantumReadinessScore).toBeGreaterThan(50);
  });

  it("halts when L2 not ready", async () => {
    const pipeline = new Layer3Pipeline({ config: { skipSphincsAttestation: true } });
    const res = await pipeline.sign({
      layer2: { requestId: "x", readyForSigning: false },
      chainId: 1,
    });
    expect(res.readyForExecution).toBe(false);
    expect(res.errors?.[0]?.code).toBe("L2_NOT_READY");
  });
});
