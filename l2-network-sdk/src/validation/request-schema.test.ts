import { describe, expect, it } from "vitest";
import { parseL2NetworkRequest } from "./request-schema.js";

describe("parseL2NetworkRequest", () => {
  it("parses bridge payload", () => {
    const req = parseL2NetworkRequest({
      targetChain: "arbitrum",
      intent: "bridge",
      bridge: {
        type: "ccip",
        recipient: "0x0000000000000000000000000000000000000001",
      },
      dryRun: true,
    });
    expect(req.bridge?.type).toBe("ccip");
    expect(req.bridge?.recipient).toMatch(/^0x/i);
  });

  it("rejects invalid targetChain", () => {
    expect(() =>
      parseL2NetworkRequest({ targetChain: "ethereum", intent: "swap" })
    ).toThrow();
  });
});
