import { afterEach, describe, expect, it } from "vitest";
import {
  assertProductionKeystorePassword,
  isProductionEnv,
  resolveLayer3Config,
} from "./resolve-config.js";

afterEach(() => {
  delete process.env.PQC_ENV;
  delete process.env.PQC_FAST_MODE;
  delete process.env.PQC_KEYSTORE_PASSWORD;
});

describe("resolveLayer3Config", () => {
  it("enables strict env in production", () => {
    process.env.PQC_ENV = "production";
    process.env.PQC_KEYSTORE_PASSWORD = "strong-secret-test";
    const cfg = resolveLayer3Config();
    expect(cfg.gate0.strictEnv).toBe(true);
    expect(cfg.skipSphincsAttestation).toBe(false);
  });

  it("allows fast mode only outside production", () => {
    delete process.env.PQC_ENV;
    process.env.PQC_FAST_MODE = "1";
    const cfg = resolveLayer3Config();
    expect(cfg.skipSphincsAttestation).toBe(true);
    expect(isProductionEnv()).toBe(false);
  });

  it("rejects default password in production", () => {
    process.env.PQC_ENV = "production";
    delete process.env.PQC_KEYSTORE_PASSWORD;
    expect(() => assertProductionKeystorePassword()).toThrow(/PQC_KEYSTORE_PASSWORD/);
  });
});
