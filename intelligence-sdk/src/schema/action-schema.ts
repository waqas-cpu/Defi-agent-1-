import { z } from "zod";

const conditionSchema = z.object({
  metric: z.enum(["price", "health_factor", "time"]),
  operator: z.enum([">", ">=", "<", "<=", "=="]),
  value: z.number(),
  asset: z.string().optional(),
});

const subActionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["swap", "supply", "borrow", "repay", "withdraw", "bridge", "custom"]),
  protocol: z.string().min(1),
  tokenIn: z.string().min(1),
  tokenOut: z.string().optional(),
  amountIn: z.string().regex(/^\d+(\.\d+)?$/),
  dependsOn: z.array(z.string()).default([]),
  chainId: z.number().int().positive().optional(),
  slippageBps: z.number().int().min(1).max(500).optional(),
  metadata: z.record(z.unknown()).optional(),
});

export const actionTreeSchema = z.object({
  version: z.literal("action-tree-v1"),
  rootActionId: z.string(),
  actions: z.array(subActionSchema).min(1),
  conditions: z.array(conditionSchema).default([]),
  narrative: z.string().optional(),
});

export type ActionSchemaType = z.infer<typeof actionTreeSchema>;

export function assertAcyclic(tree: ActionSchemaType): void {
  const ids = new Set(tree.actions.map((a) => a.id));
  for (const a of tree.actions) {
    for (const d of a.dependsOn) {
      if (!ids.has(d)) {
        throw new Error(`G2: dependency ${d} not found for action ${a.id}`);
      }
    }
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (id: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      throw new Error(`G2: cycle detected at action ${id}`);
    }
    visiting.add(id);
    const node = tree.actions.find((x) => x.id === id);
    if (!node) {
      visiting.delete(id);
      return;
    }
    for (const d of node.dependsOn) {
      dfs(d);
    }
    visiting.delete(id);
    visited.add(id);
  };

  for (const a of tree.actions) {
    dfs(a.id);
  }
}
