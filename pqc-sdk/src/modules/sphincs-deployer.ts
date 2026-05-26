import { slh_dsa_shake_256s } from "@noble/post-quantum/slh-dsa.js";
import { keccak256 } from "viem";
import type { DeployAttestation } from "../types/index.js";
import type { Hex } from "viem";

export interface SphincsKeypair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export function generateSphincsKeypair(): SphincsKeypair {
  const keys = slh_dsa_shake_256s.keygen();
  return { publicKey: keys.publicKey, secretKey: keys.secretKey };
}

export function signDeploymentBytecode(
  secretKey: Uint8Array,
  bytecode: Hex,
  expectedLifetimeYears: number
): DeployAttestation {
  if (expectedLifetimeYears < 10) {
    throw new Error("LIFETIME_TOO_SHORT: SPHINCS+ reserved for >10 year attestations");
  }
  const deployHash = keccak256(bytecode);
  const hashBytes = new TextEncoder().encode(deployHash);
  const sig = slh_dsa_shake_256s.sign(hashBytes, secretKey);
  return {
    scheme: "SLH-DSA-SHAKE-256s",
    bytecodeHash: deployHash,
    signature: Buffer.from(sig).toString("hex"),
    signatureSize: sig.length,
  };
}

export function verifyDeployment(
  publicKey: Uint8Array,
  bytecodeHash: Hex,
  signature: Uint8Array
): boolean {
  const hashBytes = new TextEncoder().encode(bytecodeHash);
  return slh_dsa_shake_256s.verify(signature, hashBytes, publicKey);
}
