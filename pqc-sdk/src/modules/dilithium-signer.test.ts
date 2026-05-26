import { describe, expect, it } from "vitest";
import {
  ML_DSA65_PUB,
  ML_DSA65_SEC,
  ML_DSA65_SIG,
  generateDilithiumKeypair,
  roundTripCheck,
} from "./dilithium-signer.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

describe("ML-DSA-65", () => {
  it("generates FIPS 204 key sizes", () => {
    const keys = generateDilithiumKeypair();
    expect(keys.publicKey.length).toBe(ML_DSA65_PUB);
    expect(keys.secretKey.length).toBe(ML_DSA65_SEC);
    expect(roundTripCheck(keys)).toBe(true);
  });

  it("rejects malformed public key size in verify path", () => {
    const keys = generateDilithiumKeypair();
    const msg = new TextEncoder().encode("test");
    const badKey = new Uint8Array(1000);
    const sig = ml_dsa65.sign(msg, keys.secretKey);
    expect(sig.length).toBe(ML_DSA65_SIG);
    expect(() => ml_dsa65.verify(sig, msg, badKey)).toThrow();
  });
});
