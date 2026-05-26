import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { deriveAesKey } from "../crypto/hkdf.js";
import { fingerprintPubkey } from "../crypto/encoding.js";
import type { KyberChannelProof } from "../types/index.js";

export const ML_KEM768_PUB = ml_kem768.lengths.publicKey;
export const ML_KEM768_SEC = ml_kem768.lengths.secretKey;
export const ML_KEM768_CT = ml_kem768.lengths.cipherText;

const DEFAULT_CONTEXT = "defi-agent-v1";

export interface KyberKeypair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export function generateKyberKeypair(seed?: Uint8Array): KyberKeypair {
  const keys = seed ? ml_kem768.keygen(seed) : ml_kem768.keygen();
  return { publicKey: keys.publicKey, secretKey: keys.secretKey };
}

export function encapsulateForContext(
  recipientPublicKey: Uint8Array,
  contextLabel: string
): { cipherText: Uint8Array; sharedSecret: Uint8Array; aesKey: Uint8Array } {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(recipientPublicKey);
  const aesKey = deriveAesKey(sharedSecret, contextLabel);
  return { cipherText, sharedSecret, aesKey };
}

export function decapsulateForContext(
  secretKey: Uint8Array,
  cipherText: Uint8Array,
  contextLabel: string
): Uint8Array {
  const sharedSecret = ml_kem768.decapsulate(cipherText, secretKey);
  return deriveAesKey(sharedSecret, contextLabel);
}

export function buildChannelProof(
  localPublicKey: Uint8Array,
  contextLabel = DEFAULT_CONTEXT
): KyberChannelProof {
  const { cipherText } = encapsulateForContext(localPublicKey, contextLabel);
  return {
    contextLabel,
    ciphertext: Buffer.from(cipherText).toString("hex"),
    pubkeyFingerprint: fingerprintPubkey(localPublicKey),
  };
}
