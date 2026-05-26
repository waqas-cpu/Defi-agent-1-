import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { slh_dsa_shake_256s } from "@noble/post-quantum/slh-dsa.js";
import type { Layer3GateConfig } from "../config/layer3-config.js";
import {
  EncryptedKeystore,
  type KeystoreMaterial,
} from "../keystore/encrypted-keystore.js";
import { generateDilithiumKeypair } from "./dilithium-signer.js";
import { generateKyberKeypair } from "./kyber-channel.js";
import { generateSphincsKeypair } from "./sphincs-deployer.js";

export type CryptoSuiteName = "pq-v1" | "hybrid-v1";

export interface CryptoHealth {
  suite: CryptoSuiteName;
  keystoreEncrypted: boolean;
  dilithiumKeyAgeMs?: number;
  kyberKeyAgeMs?: number;
  algorithms: {
    signature: string;
    kem: string;
    deploy: string;
    hash: string;
  };
}

export class CryptoOrchestrator {
  private material: KeystoreMaterial | null = null;
  private loadedAt = 0;

  constructor(
    private readonly config: Layer3GateConfig,
    private readonly keystore = EncryptedKeystore.fromEnv()
  ) {}

  async ensureKeyMaterial(): Promise<KeystoreMaterial> {
    if (this.material) return this.material;

    const encrypted = await this.keystore.isEncryptedVolume();
    if (encrypted) {
      this.material = await this.keystore.load();
      this.loadedAt = Date.now();
      return this.material;
    }

    const dilithium = generateDilithiumKeypair();
    const kyber = generateKyberKeypair();
    const sphincs = generateSphincsKeypair();
    this.material = EncryptedKeystore.materialFromKeys({
      dilithium,
      kyber,
      sphincs,
    });
    await this.keystore.save(this.material);
    this.loadedAt = Date.now();
    return this.material;
  }

  getBytes() {
    if (!this.material) throw new Error("PQC-005: Key material not provisioned");
    return EncryptedKeystore.materialToBytes(this.material);
  }

  async health(): Promise<CryptoHealth> {
    const encrypted = await this.keystore.isEncryptedVolume();
    return {
      suite: this.config.gate6.cryptoSuite as CryptoSuiteName,
      keystoreEncrypted: encrypted,
      ...(this.loadedAt
        ? {
            dilithiumKeyAgeMs: Date.now() - this.loadedAt,
            kyberKeyAgeMs: Date.now() - this.loadedAt,
          }
        : {}),
      algorithms: {
        signature: "ml-dsa-65",
        kem: "ml-kem-768",
        deploy: "slh-dsa-shake-256s",
        hash: "sha3-256",
      },
    };
  }

  static checkNoblePresent(): { ok: boolean; violations: string[] } {
    const violations: string[] = [];
    try {
      if (!ml_dsa65.lengths.publicKey) violations.push("ml_dsa65 unavailable");
      if (!ml_kem768.lengths.publicKey) violations.push("ml_kem768 unavailable");
      if (!slh_dsa_shake_256s.lengths.publicKey)
        violations.push("slh_dsa_shake_256s unavailable");
    } catch (e) {
      violations.push(`NOBLE_LOAD_FAILED: ${e instanceof Error ? e.message : String(e)}`);
    }
    return { ok: violations.length === 0, violations };
  }
}
