import { z } from "zod";

const hex32 = z.string().regex(/^0x[a-fA-F0-9]{64}$/);

const validatedPlanSchema = z.object({
  version: z.literal("l2-v1"),
  network: z.string().min(1),
  steps: z
    .array(
      z.object({
        stepIndex: z.number().int().nonnegative(),
        calldata: z.string().regex(/^0x[a-fA-F0-9]*$/),
        to: z.string().regex(/^0x[a-fA-F0-9]{40}$/i),
        value: z.union([z.bigint(), z.string(), z.number()]).transform((v) => BigInt(v)),
        gasLimit: z.union([z.bigint(), z.string(), z.number()]).transform((v) => BigInt(v)),
      })
    )
    .min(1),
  proofs: z.object({
    g1: hex32,
    g2: hex32,
    g3: hex32,
    g4: hex32,
    g5: hex32,
  }),
  l1BundleProofs: z.record(z.string(), hex32),
  metadata: z.object({
    simulatedAt: z.string(),
    simulationMode: z.string(),
    forkBlockNumber: z.string().optional(),
  }),
});

export const layer3RequestSchema = z.object({
  layer2: z.object({
    requestId: z.string().min(1),
    readyForSigning: z.literal(true),
    validatedPlan: validatedPlanSchema,
  }),
  chainId: z.number().int().positive(),
  txValueUsd: z.number().nonnegative().optional(),
  guardianSignatures: z.record(z.string(), z.string()).optional(),
  encryptPayload: z.boolean().optional(),
  deployBytecode: z.string().regex(/^0x[a-fA-F0-9]+$/).optional(),
  expectedLifetimeYears: z.number().min(10).optional(),
  complianceInputs: z
    .object({
      positionSize: z.union([z.bigint(), z.string(), z.number()]).transform((v) => BigInt(v)),
      riskThreshold: z.union([z.bigint(), z.string(), z.number()]).transform((v) => BigInt(v)),
      maxSlippageBps: z.union([z.bigint(), z.string(), z.number()]).transform((v) => BigInt(v)),
    })
    .optional(),
});

export type ParsedLayer3Request = z.infer<typeof layer3RequestSchema>;

export function parseLayer3Request(input: unknown): ParsedLayer3Request {
  return layer3RequestSchema.parse(input);
}
