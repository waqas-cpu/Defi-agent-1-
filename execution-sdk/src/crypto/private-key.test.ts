import { describe, expect, it } from "vitest";
import { MOCK_EXECUTION_PRIVATE_KEY } from "./mock-wallet.js";
import { isValidExecutionPrivateKey, parseExecutionPrivateKey } from "./private-key.js";

describe("execution private key", () => {
  it("accepts 32-byte hex keys", () => {
    expect(isValidExecutionPrivateKey(MOCK_EXECUTION_PRIVATE_KEY)).toBe(true);
    expect(parseExecutionPrivateKey(MOCK_EXECUTION_PRIVATE_KEY)).toBe(
      MOCK_EXECUTION_PRIVATE_KEY
    );
  });

  it("rejects malformed keys", () => {
    expect(isValidExecutionPrivateKey("not-a-key")).toBe(false);
    expect(isValidExecutionPrivateKey("0xshort")).toBe(false);
    expect(
      isValidExecutionPrivateKey(
        "0xac0974bec39a17e36ba4a6b0d4c2ef9448888888888888888888888888888888888"
      )
    ).toBe(false);
    expect(parseExecutionPrivateKey(undefined)).toBeUndefined();
  });
});
