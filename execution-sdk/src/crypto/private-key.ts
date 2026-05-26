import type { Hex } from "viem";

/** 32-byte secp256k1 private key as 0x + 64 hex digits. */
const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;

export function isValidExecutionPrivateKey(value: string | undefined): value is Hex {
  return typeof value === "string" && PRIVATE_KEY_RE.test(value.trim());
}

export function parseExecutionPrivateKey(
  value: string | undefined
): Hex | undefined {
  const trimmed = value?.trim();
  return isValidExecutionPrivateKey(trimmed) ? (trimmed as Hex) : undefined;
}

export {
  MOCK_EXECUTION_PRIVATE_KEY,
  MOCK_EXECUTION_WALLET_ADDRESS,
  ANVIL_DEV_PRIVATE_KEY,
} from "./mock-wallet.js";
