import { z } from "zod";

const hex32 = z.string().regex(/^0x[a-fA-F0-9]{64}$/);
const signedBundleSchema = z.object({
  version: z.literal("l3-v1"),
  chainId: z.number().int().positive(),
  readyForExecution: z.literal(true),
  validatedPlan: z.object({
    version: z.literal("l2-v1"),
    network: z.enum(["ethereum_sepolia", "arbitrum_sepolia", "zksync_sepolia"]),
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
    metadata: z.object({
      simulatedAt: z.string(),
      simulationMode: z.string(),
    }),
  }),
  dilithium: z.object({
    scheme: z.literal("ML-DSA-65"),
    value: z.string().min(1),
    txBoundHash: hex32,
    pubkeyFingerprint: hex32,
    timestamp: z.number(),
  }),
  proofs: z.object({
    g0: hex32,
    g1: hex32,
    g2: hex32,
    g3: hex32,
    g4: hex32,
    g5: hex32,
    g6: hex32,
  }),
  metadata: z.object({
    signedAt: z.string(),
    quantumReadinessScore: z.number(),
    cryptoSuite: z.string(),
  }),
  safe: z
    .object({
      threshold: z.number().int().positive(),
      guardians: z.array(z.string()),
      signaturesCollected: z.number().int().nonnegative(),
      passed: z.boolean(),
    })
    .optional(),
  zk: z
    .object({
      compliant: z.boolean(),
      mode: z.string(),
    })
    .optional(),
});

export const layer4RequestSchema = z.object({
  signedBundle: signedBundleSchema,
  account: z.string().regex(/^0x[a-fA-F0-9]{40}$/i).optional(),
  txValueUsd: z.number().nonnegative().optional(),
  mevToleranceEth: z.number().nonnegative().optional(),
  gasBudgetWei: z
    .union([z.bigint(), z.string(), z.number()])
    .transform((v) => BigInt(v))
    .optional(),
  dryRun: z.boolean().optional(),
  mevSandwichRisk: z.enum(["none", "low", "medium", "high"]).optional(),
});

export function parseLayer4Request(input: unknown) {
  return layer4RequestSchema.parse(input);
}
