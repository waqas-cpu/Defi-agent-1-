import { z } from "zod";

export const l2NetworkRequestSchema = z.object({
  targetChain: z.enum(["zksync", "arbitrum", "auto"]),
  intent: z.enum(["execute", "swap", "bridge", "withdraw_l1"]),
  chainId: z.number().int().positive().optional(),
  protocol: z.string().optional(),
  requiresGasAbstraction: z.boolean().optional(),
  paymasterAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/i).optional(),
  estimatedGasWei: z
    .union([z.bigint(), z.string(), z.number()])
    .transform((v) => BigInt(v))
    .optional(),
  txValueUsd: z.number().nonnegative().optional(),
  bridge: z
    .object({
      type: z.enum(["ccip", "cctp", "native", "across"]),
      recipient: z.string().regex(/^0x[a-fA-F0-9]{40}$/i).optional(),
      token: z.string().regex(/^0x[a-fA-F0-9]{40}$/i).optional(),
      amount: z
        .union([z.bigint(), z.string(), z.number()])
        .transform((v) => BigInt(v))
        .optional(),
      encodedPayload: z.string().regex(/^0x[a-fA-F0-9]*$/).optional(),
    })
    .optional(),
  slaFastLiquidity: z.boolean().optional(),
  dryRun: z.boolean().optional(),
});

export function safeParseL2NetworkRequest(input: unknown) {
  return l2NetworkRequestSchema.safeParse(input);
}

export function parseL2NetworkRequest(input: unknown) {
  return l2NetworkRequestSchema.parse(input);
}
