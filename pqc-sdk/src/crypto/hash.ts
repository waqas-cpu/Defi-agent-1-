import { keccak256, stringToHex } from "viem";

function jsonReplacer(_key: string, val: unknown): unknown {
  if (typeof val === "bigint") return val.toString();
  return val;
}

export function hashJsonPayload(value: unknown): `0x${string}` {
  const json = JSON.stringify(value, jsonReplacer);
  return keccak256(stringToHex(json));
}

export function hashConcat(parts: `0x${string}`[]): `0x${string}` {
  const joined = parts.map((p) => p.slice(2)).join("");
  return keccak256(`0x${joined}` as `0x${string}`);
}
