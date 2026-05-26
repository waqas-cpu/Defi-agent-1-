import type { Address, Hex, PublicClient } from "viem";

export interface NonceSlot {
  nonce: number;
  status: "queued" | "pending" | "confirmed" | "stuck" | "dry_run";
  txHash?: Hex;
  assignedAt: number;
}

export class NonceManager {
  private readonly inflight = new Map<string, NonceSlot[]>();
  private synced = new Map<string, number>();

  private key(chainId: number, account: Address): string {
    return `${chainId}:${account.toLowerCase()}`;
  }

  async syncFromChain(
    client: PublicClient,
    chainId: number,
    account: Address
  ): Promise<number> {
    const n = await client.getTransactionCount({ address: account, blockTag: "pending" });
    this.synced.set(this.key(chainId, account), n);
    return n;
  }

  async acquire(
    client: PublicClient,
    chainId: number,
    account: Address,
    maxInFlight: number
  ): Promise<number> {
    const k = this.key(chainId, account);
    const list = this.inflight.get(k) ?? [];
    const pending = list.filter((s) => s.status === "pending" || s.status === "queued");
    if (pending.length >= maxInFlight) {
      throw new Error(`MAX_IN_FLIGHT: ${pending.length} >= ${maxInFlight}`);
    }
    let next = this.synced.get(k);
    if (next === undefined) {
      next = await this.syncFromChain(client, chainId, account);
    }
    const nonce = next;
    this.synced.set(k, next + 1);
    list.push({ nonce, status: "queued", assignedAt: Date.now() });
    this.inflight.set(k, list);
    return nonce;
  }

  mark(
    chainId: number,
    account: Address,
    nonce: number,
    status: NonceSlot["status"],
    txHash?: Hex
  ): void {
    const k = this.key(chainId, account);
    const list = this.inflight.get(k) ?? [];
    const slot = list.find((s) => s.nonce === nonce);
    if (slot) {
      slot.status = status;
      if (txHash) slot.txHash = txHash;
    }
  }

  detectStuck(chainId: number, account: Address, timeoutMs: number): number[] {
    const k = this.key(chainId, account);
    const now = Date.now();
    return (this.inflight.get(k) ?? [])
      .filter(
        (s) =>
          s.status === "pending" && now - s.assignedAt > timeoutMs
      )
      .map((s) => s.nonce);
  }
}
