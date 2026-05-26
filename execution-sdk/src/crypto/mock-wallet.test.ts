import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { Layer4Pipeline } from "../pipeline/layer4-pipeline.js";
import { sampleL4Bundle } from "../test-fixtures/l4-sample-bundle.js";
import {
  applyMockExecutionWalletToEnv,
  describeMockExecutionWallet,
  MOCK_EXECUTION_WALLET_ADDRESS,
  resolveExecutionPrivateKey,
} from "./mock-wallet.js";
import { isValidExecutionPrivateKey } from "./private-key.js";

describe("mock execution wallet", () => {
  const prevKey = process.env.EXECUTION_PRIVATE_KEY;
  const prevMock = process.env.EXECUTION_USE_MOCK_WALLET;
  const prevEnv = process.env.EXECUTION_ENV;

  beforeEach(() => {
    process.env.EXECUTION_ENV = "development";
  });

  afterEach(() => {
    if (prevKey === undefined) delete process.env.EXECUTION_PRIVATE_KEY;
    else process.env.EXECUTION_PRIVATE_KEY = prevKey;
    if (prevMock === undefined) delete process.env.EXECUTION_USE_MOCK_WALLET;
    else process.env.EXECUTION_USE_MOCK_WALLET = prevMock;
    if (prevEnv === undefined) delete process.env.EXECUTION_ENV;
    else process.env.EXECUTION_ENV = prevEnv;
  });

  it("exposes known mock address for Hardhat account #0", () => {
    const w = describeMockExecutionWallet();
    expect(w.address).toBe(MOCK_EXECUTION_WALLET_ADDRESS);
    expect(w.address).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
    expect(isValidExecutionPrivateKey(w.privateKey)).toBe(true);
  });

  it("resolves mock key when env is empty in development", () => {
    delete process.env.EXECUTION_PRIVATE_KEY;
    const pk = resolveExecutionPrivateKey();
    expect(pk).toBe(describeMockExecutionWallet().privateKey);
  });

  it("runs Layer4 dry-run with mock wallet applied to env", async () => {
    applyMockExecutionWalletToEnv();
    const pipeline = new Layer4Pipeline({ config: { gate5: { liveBroadcast: false } } });
    const res = await pipeline.execute({
      signedBundle: sampleL4Bundle(),
      dryRun: true,
      txValueUsd: 250,
    });

    expect(res.executed).toBe(true);
    expect(res.executionBundle?.metadata.account).toBe(MOCK_EXECUTION_WALLET_ADDRESS);
    expect(res.executionBundle?.version).toBe("l4-v1");
  });
});
