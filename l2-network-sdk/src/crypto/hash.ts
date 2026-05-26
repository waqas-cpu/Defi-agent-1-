import { keccak256, toHex } from "viem";
import type { Hex } from "viem";

export function hashJsonPayload(value: unknown): Hex {
  const json = JSON.stringify(value, (_k, v) =>
    typeof v === "bigint" ? v.toString() : v
  );
  return keccak256(toHex(new TextEncoder().encode(json)));
}

export function hashConcat(parts: Hex[]): Hex {
  const joined = parts.map((p) => p.slice(2)).join("");
  return keccak256(`0x${joined}` as Hex);
}
