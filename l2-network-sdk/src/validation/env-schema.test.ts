import { describe, expect, it, afterEach } from "vitest";
import {
  isLiveMode,
  isProductionEnv,
  resolveDryRun,
  shouldRelaxGates,
} from "../config/resolve-config.js";
import { validateL2NetworkEnv } from "./env-schema.js";

describe("production env validation", () => {
  const saved: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  function saveEnv(keys: string[]) {
    for (const k of keys) saved[k] = process.env[k];
  }

  it("strict env requires LINK and ETH_USD_PRICE", () => {
    saveEnv(["LINK_TOKEN_ADDRESS", "ETH_USD_PRICE", "ZKSYNC_RPC_URL"]);
    delete process.env.LINK_TOKEN_ADDRESS;
    delete process.env.ETH_USD_PRICE;
    delete process.env.ZKSYNC_RPC_URL;
    const r = validateL2NetworkEnv(true);
    expect(r.passed).toBe(false);
    expect(r.violations.some((v) => v.includes("LINK_TOKEN_ADDRESS"))).toBe(true);
  });

  it("resolveDryRun is false when L2_NETWORK_LIVE=true", () => {
    saveEnv(["L2_NETWORK_LIVE", "L2_NETWORK_ENV"]);
    process.env.L2_NETWORK_LIVE = "true";
    process.env.L2_NETWORK_ENV = "development";
    expect(resolveDryRun()).toBe(false);
    expect(shouldRelaxGates(resolveDryRun())).toBe(false);
  });

  it("production defaults to dry-run when not live", () => {
    saveEnv(["L2_NETWORK_ENV", "L2_NETWORK_LIVE", "NODE_ENV"]);
    process.env.L2_NETWORK_ENV = "production";
    delete process.env.L2_NETWORK_LIVE;
    expect(isProductionEnv()).toBe(true);
    expect(isLiveMode()).toBe(false);
    expect(resolveDryRun()).toBe(true);
    expect(shouldRelaxGates(resolveDryRun())).toBe(true);
  });
});
