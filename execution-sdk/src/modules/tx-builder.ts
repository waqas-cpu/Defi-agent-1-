import { getAddress, keccak256, type Address, type Hex, type PublicClient } from "viem";
import type { BuiltTransaction, L2ValidatedPlan, TransactionApprovalRequest } from "../types/index.js";
import { hashJsonPayload } from "../crypto/hash.js";

export function buildTransactionsFromPlan(
  plan: L2ValidatedPlan,
  chainId: number
): BuiltTransaction[] {
  return plan.steps.map((s) => ({
    stepIndex: s.stepIndex,
    to: getAddress(s.to),
    data: s.calldata,
    value: s.value,
    gas: s.gasLimit,
    chainId,
    type: "eip1559" as const,
  }));
}

export async function preflightSimulate(
  client: PublicClient,
  account: Address,
  built: BuiltTransaction,
  maxGas: bigint
): Promise<{
  success: boolean;
  gas: bigint;
  revertReason?: string;
}> {
  try {
    await client.call({
      account,
      to: built.to,
      data: built.data,
      value: built.value,
      gas: built.gas > maxGas ? maxGas : built.gas,
    });
    return { success: true, gas: built.gas };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, gas: 0n, revertReason: msg.slice(0, 500) };
  }
}

export function buildApprovalRequests(
  built: BuiltTransaction[],
  simResults: Array<{ success: boolean; gas: bigint; revertReason?: string }>,
  riskFlags: string[]
): TransactionApprovalRequest[] {
  return built.map((tx, i) => {
    const sim = simResults[i]!;
    const payload = hashJsonPayload({ ...tx, simOk: sim.success });
    return {
      stepIndex: tx.stepIndex,
      txHash: keccak256(payload),
      built: tx,
      simulatedSuccess: sim.success,
      simulatedGas: sim.gas,
      ...(sim.revertReason ? { revertReason: sim.revertReason } : {}),
      riskFlags,
    };
  });
}
