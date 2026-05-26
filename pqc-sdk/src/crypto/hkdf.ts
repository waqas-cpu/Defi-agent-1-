import { hkdf } from "@noble/hashes/hkdf";
import { sha3_256 } from "@noble/hashes/sha3";

/** HKDF-SHA3-256 per M2-SCE spec */
export function deriveAesKey(
  sharedSecret: Uint8Array,
  info: string,
  length = 32
): Uint8Array {
  return hkdf(sha3_256, sharedSecret, undefined, info, length);
}
