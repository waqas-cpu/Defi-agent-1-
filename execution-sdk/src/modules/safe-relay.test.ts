import { describe, expect, it } from "vitest";
import { evaluateSafePath } from "./safe-relay.js";
import type { L3SignedBundle } from "../types/index.js";

const bundle = { safe: { threshold: 2, guardians: [], signaturesCollected: 2, passed: true } } as L3SignedBundle;

describe("Safe relay (EXEC-GATE-04)", () => {
  it("skips Safe when value below threshold", () => {
    const s = evaluateSafePath(1_000, 50_000, bundle);
    expect(s.required).toBe(false);
    expect(s.passed).toBe(true);
  });

  it("blocks high value without approvals", () => {
    const s = evaluateSafePath(80_000, 50_000, {
      safe: { threshold: 2, guardians: [], signaturesCollected: 0, passed: false },
    } as L3SignedBundle);
    expect(s.required).toBe(true);
    expect(s.passed).toBe(false);
    expect(s.status).toBe("pending_approvals");
  });

  it("allows high value when Safe passed", () => {
    const s = evaluateSafePath(80_000, 50_000, bundle);
    expect(s.required).toBe(true);
    expect(s.passed).toBe(true);
    expect(s.status).toBe("ready_to_execute");
  });
});
