import { createPublicClient, http } from "viem";
import { arbitrumSepolia } from "viem/chains";
import type { Hex } from "viem";
import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { createArbitrumTransport } from "./arbitrum-execution.js";

export interface SequencerHealth {
  ok: boolean;
  latencyMs: number;
  reason?: string;
}

/** Rule: health probe before direct sequencer submission. */
export async function checkSequencer(seqUrl?: string): Promise<SequencerHealth> {
  const url = seqUrl?.trim() || process.env.ARB_SEQ_URL?.trim();
  if (!url) {
    return { ok: false, latencyMs: 0, reason: "ARB_SEQ_URL not configured" };
  }

  const t0 = Date.now();
  try {
    const client = createPublicClient({
      chain: arbitrumSepolia,
      transport: http(url, { timeout: 5_000 }),
    });
    await client.getBlockNumber();
    const latencyMs = Date.now() - t0;
    return { ok: true, latencyMs };
  } catch (e) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      reason: e instanceof Error ? e.message : String(e),
    };
  }
}

export interface SubmitResult {
  route: "sequencer_direct" | "public_rpc" | "deterministic";
  txHash: Hex;
  latencyMs: number;
}

/** Rule: <100ms timeout on direct submit; fallback to public RPC if unhealthy. */
export async function submitTransaction(
  config: L2NetworkGateConfig["gate3"],
  opts: {
    serializedTx?: Hex;
    dryRun?: boolean;
  }
): Promise<SubmitResult> {
  if (opts.dryRun || !opts.serializedTx) {
    return {
      route: "deterministic",
      txHash: `0x${"dry".repeat(32)}` as Hex,
      latencyMs: 0,
    };
  }

  const health = await checkSequencer();
  if (!health.ok) {
    return submitViaPublicRpc(opts.serializedTx);
  }

  const seqUrl = process.env.ARB_SEQ_URL!.trim();
  const t0 = Date.now();
  try {
    const client = createPublicClient({
      chain: arbitrumSepolia,
      transport: http(seqUrl, { timeout: config.sequencerTimeoutMs }),
    });
    const hash = await client.sendRawTransaction({
      serializedTransaction: opts.serializedTx,
    });
    const latencyMs = Date.now() - t0;
    if (latencyMs > config.sequencerTimeoutMs) {
      return submitViaPublicRpc(opts.serializedTx);
    }
    return { route: "sequencer_direct", txHash: hash, latencyMs };
  } catch {
    return submitViaPublicRpc(opts.serializedTx);
  }
}

export async function submitViaPublicRpc(serializedTx: Hex): Promise<SubmitResult> {
  const t0 = Date.now();
  const client = createPublicClient({
    chain: arbitrumSepolia,
    transport: createArbitrumTransport(),
  });
  const hash = await client.sendRawTransaction({ serializedTransaction: serializedTx });
  return {
    route: "public_rpc",
    txHash: hash,
    latencyMs: Date.now() - t0,
  };
}
