import { describe, expect, it } from "vitest";
import { parseLayer4Request } from "./request-schema.js";
import { sampleL4Bundle } from "../test-fixtures/l4-sample-bundle.js";

describe("parseLayer4Request", () => {
  it("preserves L3 safe metadata for EXEC-GATE-04", () => {
    const parsed = parseLayer4Request({
      signedBundle: sampleL4Bundle({
        safe: {
          threshold: 2,
          guardians: ["0x1", "0x2"],
          signaturesCollected: 2,
          passed: true,
        },
      }),
    });
    expect(parsed.signedBundle.safe?.passed).toBe(true);
    expect(parsed.signedBundle.safe?.signaturesCollected).toBe(2);
  });
});
