import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { L2NetworkPipeline } from "./l2-network-pipeline.js";
import { encodeCcipReceiver } from "../modules/ccip-bridge.js";
import { resolveExecutionTarget } from "../routing/resolve-target.js";
import {
  assertBlockingGatesPassed,
  assertSuccessfulPlan,
  BLOCKING_GATE_IDS,
} from "../test-fixtures/pipeline-assertions.js";

const TEST_PAYMASTER = "0x0000000000000000000000000000000000000001";
const TEST_LINK = "0x514910771AF9Ca656af990dE584a14DaF3B214c5";

describe("L2NetworkPipeline", () => {
  const pipeline = new L2NetworkPipeline();
  let prevPaymaster: string | undefined;
  let prevLink: string | undefined;
  let prevEnv: string | undefined;

  beforeEach(() => {
    prevPaymaster = process.env.PAYMASTER_ADDR;
    prevLink = process.env.LINK_TOKEN_ADDRESS;
    prevEnv = process.env.L2_NETWORK_ENV;
    process.env.L2_NETWORK_ENV = "development";
  });

  afterEach(() => {
    if (prevPaymaster === undefined) delete process.env.PAYMASTER_ADDR;
    else process.env.PAYMASTER_ADDR = prevPaymaster;
    if (prevLink === undefined) delete process.env.LINK_TOKEN_ADDRESS;
    else process.env.LINK_TOKEN_ADDRESS = prevLink;
    if (prevEnv === undefined) delete process.env.L2_NETWORK_ENV;
    else process.env.L2_NETWORK_ENV = prevEnv;
  });

  it("passes all blocking gates and emits l2-net-v1 with g5 proof (zkSync primary)", async () => {
    const res = await pipeline.plan({
      targetChain: "auto",
      intent: "swap",
      protocol: "curve",
      dryRun: true,
    });

    assertSuccessfulPlan(res);
    expect(res.networkPlan?.resolvedChain).toBe("zksync");
    expect(res.networkPlan?.chainId).toBe(300);
    expect(res.routing?.componentId).toBe("l2-zks");
    expect(res.dryRun).toBe(true);
    for (const id of BLOCKING_GATE_IDS) {
      expect(res.gateResults.some((g) => g.gateId === id)).toBe(true);
    }
  });

  it("routes uniswap-v3 to Arbitrum fallback (deeper liquidity rule)", async () => {
    expect(
      resolveExecutionTarget({ targetChain: "auto", intent: "swap", protocol: "uniswap-v3" })
    ).toBe("arbitrum");

    const res = await pipeline.plan({
      targetChain: "auto",
      intent: "swap",
      protocol: "uniswap-v3",
      dryRun: true,
    });

    assertSuccessfulPlan(res);
    expect(res.networkPlan?.resolvedChain).toBe("arbitrum");
    expect(res.networkPlan?.chainId).toBe(421614);
    const g1 = res.gateResults.find((g) => g.gateId === "L2-NET-GATE-01");
    expect(g1?.metadata?.skipped).toBe(true);
    expect(res.gateResults.find((g) => g.gateId === "L2-NET-GATE-02")?.passed).toBe(true);
  });

  it("routes aave-v3 to Arbitrum", async () => {
    const res = await pipeline.plan({
      targetChain: "auto",
      intent: "swap",
      protocol: "aave-v3",
      dryRun: true,
    });
    expect(res.networkPlan?.resolvedChain).toBe("arbitrum");
  });

  it("passes zkSync AA paymaster gate when PAYMASTER_ADDR set", async () => {
    process.env.PAYMASTER_ADDR = TEST_PAYMASTER;
    const res = await pipeline.plan({
      targetChain: "zksync",
      intent: "execute",
      requiresGasAbstraction: true,
      dryRun: true,
    });

    const g1 = res.gateResults.find((g) => g.gateId === "L2-NET-GATE-01");
    expect(g1?.passed).toBe(true);
    expect(g1?.metadata?.paymasterValid).toBe(true);
  });

  it("fails zkSync gate when gas abstraction required without paymaster", async () => {
    delete process.env.PAYMASTER_ADDR;
    const res = await pipeline.plan({
      targetChain: "zksync",
      intent: "execute",
      requiresGasAbstraction: true,
      dryRun: false,
    });

    expect(res.overallPassed).toBe(false);
    const g1 = res.gateResults.find((g) => g.gateId === "L2-NET-GATE-01");
    expect(g1?.passed).toBe(false);
    expect(g1?.violations.some((v) => v.includes("ZK_AA_PAYMASTER"))).toBe(true);
  });

  it("blocks native L1 withdrawal when fast liquidity SLA required", async () => {
    const res = await pipeline.plan({
      targetChain: "arbitrum",
      intent: "withdraw_l1",
      bridge: { type: "native" },
      slaFastLiquidity: true,
      dryRun: false,
    });

    expect(res.overallPassed).toBe(false);
    expect(res.networkPlan).toBeUndefined();
    expect(
      res.gateResults.find((g) => g.gateId === "L2-NET-GATE-02")?.violations.some((v) =>
        v.includes("ARB_WITHDRAWAL_SLA")
      )
    ).toBe(true);
  });

  it("plans CCIP bridge with receiver encoding in dry-run", async () => {
    process.env.LINK_TOKEN_ADDRESS = TEST_LINK;
    const recipient = "0x0000000000000000000000000000000000000002";
    const res = await pipeline.plan({
      targetChain: "arbitrum",
      intent: "bridge",
      bridge: { type: "ccip", recipient },
      dryRun: true,
    });

    assertBlockingGatesPassed(res.gateResults);
    const g4 = res.gateResults.find((g) => g.gateId === "L2-NET-GATE-04");
    expect(g4?.passed).toBe(true);
    expect(g4?.metadata?.router).toBe("ccip");
    expect(res.networkPlan?.bridge?.receiverEncoding).toBe(encodeCcipReceiver(recipient));
  });

  it("selects across router for fast liquidity bridge intent", async () => {
    const res = await pipeline.plan({
      targetChain: "arbitrum",
      intent: "bridge",
      slaFastLiquidity: true,
      dryRun: true,
    });
    const g4 = res.gateResults.find((g) => g.gateId === "L2-NET-GATE-04");
    expect(g4?.metadata?.router).toBe("across");
  });

  it("returns structured error on invalid request", async () => {
    const res = await pipeline.plan({ targetChain: "invalid", intent: "swap" });
    expect(res.overallPassed).toBe(false);
    expect(res.errors?.[0]?.code).toBe("REQUEST_INVALID");
  });

  it("encodes CCIP receiver per spec", () => {
    const encoded = encodeCcipReceiver("0x0000000000000000000000000000000000000001");
    expect(encoded).toMatch(/^0x[a-fA-F0-9]+$/);
    expect(encoded.length).toBeGreaterThan(10);
  });
});
