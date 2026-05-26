import { keccak256 } from "viem";

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  return Uint8Array.from(Buffer.from(h, "hex"));
}

export function fingerprintPubkey(publicKey: Uint8Array): `0x${string}` {
  return keccak256(`0x${bytesToHex(publicKey)}` as `0x${string}`);
}
