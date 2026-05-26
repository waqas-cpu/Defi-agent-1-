import { randomBytes } from "@noble/post-quantum/utils.js";

export function secureRandom(bytes: number): Uint8Array {
  return randomBytes(bytes);
}
