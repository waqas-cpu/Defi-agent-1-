import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { encodePacked, keccak256 } from "viem";
import { fingerprintPubkey } from "../crypto/encoding.js";
import { secureRandom } from "../crypto/random.js";
import type { PQSignatureBundle } from "../types/index.js";

export const ML_DSA65_PUB = ml_dsa65.lengths.publicKey;
export const ML_DSA65_SEC = ml_dsa65.lengths.secretKey;
export const ML_DSA65_SIG = ml_dsa65.lengths.signature;

export interface DilithiumKeypair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export function generateDilithiumKeypair(seed?: Uint8Array): DilithiumKeypair {
  const keys = seed ? ml_dsa65.keygen(seed) : ml_dsa65.keygen();
  return { publicKey: keys.publicKey, secretKey: keys.secretKey };
}

export function bindTxHash(txHash: `0x${string}`, chainId: number): `0x${string}` {
  return keccak256(encodePacked(["bytes32", "uint256"], [txHash, BigInt(chainId)]));
}

export function signBoundMessage(
  secretKey: Uint8Array,
  boundHash: `0x${string}`
): Uint8Array {
  const msg = new TextEncoder().encode(boundHash);
  return ml_dsa65.sign(msg, secretKey);
}

export function verifyBoundMessage(
  publicKey: Uint8Array,
  boundHash: `0x${string}`,
  signature: Uint8Array
): boolean {
  const msg = new TextEncoder().encode(boundHash);
  return ml_dsa65.verify(signature, msg, publicKey);
}

export function signValidatedPlan(
  secretKey: Uint8Array,
  publicKey: Uint8Array,
  planHash: `0x${string}`,
  chainId: number
): PQSignatureBundle {
  const bound = bindTxHash(planHash, chainId);
  const sig = signBoundMessage(secretKey, bound);
  return {
    scheme: "ML-DSA-65",
    value: Buffer.from(sig).toString("hex"),
    txBoundHash: bound,
    pubkeyFingerprint: fingerprintPubkey(publicKey),
    timestamp: Date.now(),
  };
}

export function roundTripCheck(keys: DilithiumKeypair): boolean {
  const msg = new TextEncoder().encode("agentic-ide-dilithium-gate-test");
  const sig = ml_dsa65.sign(msg, keys.secretKey);
  return (
    sig.length === ML_DSA65_SIG &&
    ml_dsa65.verify(sig, msg, keys.publicKey)
  );
}
