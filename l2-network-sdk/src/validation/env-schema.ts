import { z } from "zod";
import { isLiveMode, isProductionEnv } from "../config/resolve-config.js";

const address = z.string().regex(/^0x[a-fA-F0-9]{40}$/);

export const l2NetworkEnvSchema = z.object({
  ZKSYNC_RPC_URL: z.string().url().optional(),
  ARB_SEQ_URL: z.string().url().optional(),
  ARB_RPC_URL: z.string().url().optional(),
  ARBITRUM_RPC_URL: z.string().url().optional(),
  PAYMASTER_ADDR: address.optional(),
  LINK_TOKEN_ADDRESS: address.optional(),
  ETH_USD_PRICE: z.coerce.number().positive().optional(),
});

const STRICT_REQUIRED = [
  "ZKSYNC_RPC_URL",
  "ARB_SEQ_URL",
  "ARB_RPC_URL",
  "PAYMASTER_ADDR",
  "LINK_TOKEN_ADDRESS",
  "ETH_USD_PRICE",
] as const;

export function validateL2NetworkEnv(strict: boolean): {
  passed: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  const required = strict ? [...STRICT_REQUIRED] : [];

  for (const key of required) {
    if (!process.env[key]?.trim()) violations.push(`MISSING_ENV: ${key}`);
  }

  if (strict && isProductionEnv() && isLiveMode() && process.env.L2_NETWORK_LIVE !== "true") {
    violations.push("L2_NETWORK_LIVE must be true for production live planning");
  }

  const parsed = l2NetworkEnvSchema.safeParse({
    ZKSYNC_RPC_URL: process.env.ZKSYNC_RPC_URL,
    ARB_SEQ_URL: process.env.ARB_SEQ_URL,
    ARB_RPC_URL: process.env.ARB_RPC_URL,
    ARBITRUM_RPC_URL: process.env.ARBITRUM_RPC_URL,
    PAYMASTER_ADDR: process.env.PAYMASTER_ADDR,
    LINK_TOKEN_ADDRESS: process.env.LINK_TOKEN_ADDRESS,
    ETH_USD_PRICE: process.env.ETH_USD_PRICE,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      violations.push(`ENV_SCHEMA: ${issue.path.join(".")} ${issue.message}`);
    }
  }

  return { passed: violations.length === 0, violations };
}

export function envHealthSummary(): {
  production: boolean;
  live: boolean;
  envGatePassed: boolean;
  violations: string[];
} {
  const strict = isProductionEnv();
  const { passed, violations } = validateL2NetworkEnv(strict);
  return {
    production: strict,
    live: isLiveMode(),
    envGatePassed: passed,
    violations,
  };
}
