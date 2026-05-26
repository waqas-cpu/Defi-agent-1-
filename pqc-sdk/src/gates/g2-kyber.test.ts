import { describe, expect, it } from "vitest";
import { defaultLayer3Config } from "../config/layer3-config.js";
import { encapsulateForContext, generateKyberKeypair } from "../modules/kyber-channel.js";
import { runKyberKEMGate, runKyberDecapsGate } from "./g2-kyber.js";

describe("PQC-GATE-02 Kyber", () => {
  it("passes encapsulate/decaps round-trip", () => {
    const keys = generateKyberKeypair();
    const kem = runKyberKEMGate(defaultLayer3Config.gate2, keys.publicKey, "defi-agent-v1");
    expect(kem.passed).toBe(true);
    const enc = encapsulateForContext(keys.publicKey, "defi-agent-v1");
    const dec = runKyberDecapsGate(keys.secretKey, enc.cipherText, "defi-agent-v1");
    expect(dec.passed).toBe(true);
  });

  it("rejects unauthorized context", () => {
    const keys = generateKyberKeypair();
    const r = runKyberKEMGate(defaultLayer3Config.gate2, keys.publicKey, "evil-context");
    expect(r.passed).toBe(false);
    expect(r.violations[0]).toContain("CONTEXT_UNAUTHORIZED");
  });
});
