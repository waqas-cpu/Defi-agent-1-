import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertProductionKeystorePassword, DEV_PASSWORD } from "../config/resolve-config.js";
import { bytesToHex, hexToBytes } from "../crypto/encoding.js";

export interface KeystoreMaterial {
  dilithiumPublicKey: string;
  dilithiumSecretKey: string;
  kyberPublicKey: string;
  kyberSecretKey: string;
  sphincsPublicKey: string;
  sphincsSecretKey: string;
  version: 1;
}

interface EncryptedBlob {
  version: 1;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, 32);
}

function encryptJson(data: unknown, password: string): EncryptedBlob {
  const salt = randomBytes(16);
  const key = deriveKey(password, salt);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    salt: salt.toString("hex"),
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    ciphertext: encrypted.toString("hex"),
  };
}

function decryptJson<T>(blob: EncryptedBlob, password: string): T {
  const key = deriveKey(password, Buffer.from(blob.salt, "hex"));
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(blob.iv, "hex")
  );
  decipher.setAuthTag(Buffer.from(blob.tag, "hex"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(blob.ciphertext, "hex")),
    decipher.final(),
  ]);
  return JSON.parse(plain.toString("utf8")) as T;
}

export class EncryptedKeystore {
  private readonly path: string;
  private readonly password: string;

  constructor(keystorePath: string, password?: string) {
    assertProductionKeystorePassword();
    this.path = keystorePath;
    this.password =
      password ?? process.env.PQC_KEYSTORE_PASSWORD ?? DEV_PASSWORD;
  }

  async isEncryptedVolume(): Promise<boolean> {
    try {
      const raw = await readFile(this.path, "utf8");
      const parsed = JSON.parse(raw) as EncryptedBlob;
      return parsed.version === 1 && Boolean(parsed.ciphertext);
    } catch {
      return false;
    }
  }

  async load(): Promise<KeystoreMaterial> {
    const raw = await readFile(this.path, "utf8");
    const blob = JSON.parse(raw) as EncryptedBlob;
    return decryptJson<KeystoreMaterial>(blob, this.password);
  }

  async save(material: KeystoreMaterial): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const blob = encryptJson(material, this.password);
    await writeFile(this.path, JSON.stringify(blob, null, 2), "utf8");
  }

  static fromEnv(): EncryptedKeystore {
    const path =
      process.env.PQC_KEYSTORE_PATH ??
      join(process.cwd(), "pqc-sdk", ".keystore", "keys.enc.json");
    return new EncryptedKeystore(path);
  }

  static materialToBytes(m: KeystoreMaterial): {
    dilithium: { publicKey: Uint8Array; secretKey: Uint8Array };
    kyber: { publicKey: Uint8Array; secretKey: Uint8Array };
    sphincs: { publicKey: Uint8Array; secretKey: Uint8Array };
  } {
    return {
      dilithium: {
        publicKey: hexToBytes(m.dilithiumPublicKey),
        secretKey: hexToBytes(m.dilithiumSecretKey),
      },
      kyber: {
        publicKey: hexToBytes(m.kyberPublicKey),
        secretKey: hexToBytes(m.kyberSecretKey),
      },
      sphincs: {
        publicKey: hexToBytes(m.sphincsPublicKey),
        secretKey: hexToBytes(m.sphincsSecretKey),
      },
    };
  }

  static materialFromKeys(keys: {
    dilithium: { publicKey: Uint8Array; secretKey: Uint8Array };
    kyber: { publicKey: Uint8Array; secretKey: Uint8Array };
    sphincs: { publicKey: Uint8Array; secretKey: Uint8Array };
  }): KeystoreMaterial {
    return {
      version: 1,
      dilithiumPublicKey: bytesToHex(keys.dilithium.publicKey),
      dilithiumSecretKey: bytesToHex(keys.dilithium.secretKey),
      kyberPublicKey: bytesToHex(keys.kyber.publicKey),
      kyberSecretKey: bytesToHex(keys.kyber.secretKey),
      sphincsPublicKey: bytesToHex(keys.sphincs.publicKey),
      sphincsSecretKey: bytesToHex(keys.sphincs.secretKey),
    };
  }
}
