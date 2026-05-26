import { describe, expect, it } from "vitest";
import { checkSequencer, submitTransaction } from "./sequencer-interface.js";
import { defaultL2NetworkConfig } from "../config/l2-network-config.js";

describe("sequencer interface (l2-seq)", () => {
  it("reports unhealthy when ARB_SEQ_URL missing", async () => {
    const prev = process.env.ARB_SEQ_URL;
    delete process.env.ARB_SEQ_URL;
    const health = await checkSequencer();
    expect(health.ok).toBe(false);
    expect(health.reason).toMatch(/not configured/i);
    if (prev) process.env.ARB_SEQ_URL = prev;
  });

  it("dry-run submit uses deterministic route", async () => {
    const result = await submitTransaction(defaultL2NetworkConfig.gate3, {
      dryRun: true,
    });
    expect(result.route).toBe("deterministic");
    expect(result.txHash).toMatch(/^0x/);
  });
});
