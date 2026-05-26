import { privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { isProductionEnv } from "../config/resolve-config.js";
import {
  isValidExecutionPrivateKey,
  parseExecutionPrivateKey,
} from "./private-key.js";

/**
 * Public Hardhat / Anvil account #0 — local dev & dry-run only.
 * Address: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
 * Never use with real funds or mainnet.
 */
export const MOCK_EXECUTION_PRIVATE_KEY =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex;

export const MOCK_EXECUTION_WALLET_ADDRESS: Address =
  privateKeyToAccount(MOCK_EXECUTION_PRIVATE_KEY).address;

/** @deprecated Use MOCK_EXECUTION_PRIVATE_KEY */
export const ANVIL_DEV_PRIVATE_KEY = MOCK_EXECUTION_PRIVATE_KEY;

export interface ResolveExecutionKeyOptions {
  /** When true (default in development), use mock key if env key is missing/invalid. */
  allowMockFallback?: boolean;
}

/**
 * Resolves signer key: env `EXECUTION_PRIVATE_KEY` first, then mock in development.
 */
export function resolveExecutionPrivateKey(
  opts: ResolveExecutionKeyOptions = {}
): Hex {
  const fromEnv = parseExecutionPrivateKey(process.env.EXECUTION_PRIVATE_KEY);
  if (fromEnv) return fromEnv;

  const allowMock =
    opts.allowMockFallback ??
    (!isProductionEnv() && process.env.EXECUTION_USE_MOCK_WALLET !== "0");

  if (allowMock) return MOCK_EXECUTION_PRIVATE_KEY;

  throw new Error(
    "EXECUTION_PRIVATE_KEY missing or invalid (expected 0x + 64 hex digits). " +
      "Set EXECUTION_USE_MOCK_WALLET=1 in development or use MOCK_EXECUTION_PRIVATE_KEY from mock-wallet.ts."
  );
}

/** Sets env signer to mock wallet (development / tests / verify scripts). */
export function applyMockExecutionWalletToEnv(): void {
  process.env.EXECUTION_PRIVATE_KEY = MOCK_EXECUTION_PRIVATE_KEY;
  process.env.EXECUTION_USE_MOCK_WALLET = "1";
}

export function describeMockExecutionWallet(): {
  privateKey: Hex;
  address: Address;
  label: string;
} {
  return {
    privateKey: MOCK_EXECUTION_PRIVATE_KEY,
    address: MOCK_EXECUTION_WALLET_ADDRESS,
    label: "hardhat-anvil-account-0",
  };
}
