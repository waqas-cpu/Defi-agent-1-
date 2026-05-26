import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { Layer4Pipeline } from "./layer4-pipeline.js";
import type { Layer4Request } from "../types/index.js";
import { applyMockExecutionWalletToEnv } from "../crypto/mock-wallet.js";
import {
  assertBlockingGatesPassed,
  BLOCKING_GATE_IDS,
  sampleL4Bundle,
} from "../test-fixtures/l4-sample-bundle.js";

beforeAll(() => {
  applyMockExecutionWalletToEnv();
  process.env.PQC_FAST_MODE = "1";
});

describe("Layer4Pipeline", () => {
  afterEach(() => {
    applyMockExecutionWalletToEnv();
  });

  it("dry-runs all blocking gates and returns l4-v1 bundle", async () => {
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle(),
      dryRun: true,
      txValueUsd: 100,
      mevSandwichRisk: "low",
    });

    expect(res.overallPassed).toBe(true);
    expect(res.executed).toBe(true);
    expect(res.dryRun).toBe(true);
    expect(res.errors).toBeUndefined();

    for (const id of BLOCKING_GATE_IDS) {
      const g = res.gateResults.find((r) => r.gateId === id);
      expect(g, `missing gate ${id}`).toBeDefined();
      expect(g!.passed, `${id} should pass`).toBe(true);
    }

    expect(res.executionBundle?.version).toBe("l4-v1");
    expect(res.executionBundle?.chainId).toBe(421614);
    expect(res.executionBundle?.dryRun).toBe(true);
    expect(res.executionBundle?.receipts).toHaveLength(1);
    expect(res.executionBundle?.receipts[0]?.status).toBe("dry_run");
    expect(res.executionBundle?.proofs.g0).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(res.executionBundle?.proofs.g6).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(res.executionBundle?.metadata.liveMode).toBe(false);
    expect(res.subsystemMetrics.builder.status).toBe("healthy");
  });

  it("blocks high-value without Safe approvals at EXEC-GATE-04", async () => {
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle({
        safe: {
          threshold: 2,
          guardians: ["0x1", "0x2", "0x3"],
          signaturesCollected: 0,
          passed: false,
        },
      }),
      txValueUsd: 75_000,
      dryRun: true,
    });

    expect(res.overallPassed).toBe(false);
    expect(res.executed).toBe(false);
    expect(res.executionBundle).toBeUndefined();
    const g4 = res.gateResults.find((g) => g.gateId === "EXEC-GATE-04");
    expect(g4?.passed).toBe(false);
    expect(res.errors?.some((e) => e.gate === "EXEC-GATE-04")).toBe(true);
  });

  it("allows high-value when Safe approvals are complete", async () => {
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle({
        safe: {
          threshold: 2,
          guardians: ["0x1", "0x2", "0x3"],
          signaturesCollected: 2,
          passed: true,
        },
      }),
      txValueUsd: 75_000,
      dryRun: true,
    });

    expect(res.overallPassed).toBe(true);
    expect(res.executed).toBe(true);
    const g4 = res.gateResults.find((g) => g.gateId === "EXEC-GATE-04");
    expect(g4?.passed).toBe(true);
    assertBlockingGatesPassed(res.gateResults);
  });

  it("halts early when L3 bundle is not ready", async () => {
    const pipeline = new Layer4Pipeline();
    const res = await pipeline.execute({
      signedBundle: { ...sampleL4Bundle(), readyForExecution: false } as Layer4Request["signedBundle"],
      dryRun: true,
    });

    expect(res.executed).toBe(false);
    expect(res.gateResults).toHaveLength(0);
    expect(res.errors?.[0]?.code).toBe("L3_NOT_READY");
  });

  it("fails on invalid EXECUTION_PRIVATE_KEY when mock fallback disabled", async () => {
    process.env.EXECUTION_PRIVATE_KEY = "0xnotvalid";
    process.env.EXECUTION_USE_MOCK_WALLET = "0";
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle(),
      dryRun: true,
    });

    expect(res.executed).toBe(false);
    expect(res.errors?.some((e) => e.code === "EXEC-ENV" || e.code === "EXEC_PIPELINE")).toBe(
      true
    );
  });

  it("routes MEV privately on high sandwich risk (EXEC-GATE-03)", async () => {
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle(),
      dryRun: true,
      txValueUsd: 100,
      mevSandwichRisk: "high",
    });

    expect(res.overallPassed).toBe(true);
    const g3 = res.gateResults.find((g) => g.gateId === "EXEC-GATE-03");
    expect(g3?.passed).toBe(true);
    expect(res.executionBundle?.routing[0]?.route).not.toBe("public_rpc");
  });
});
