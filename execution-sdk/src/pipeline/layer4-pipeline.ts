import { randomUUID } from "node:crypto";
import { getAddress, type Address, type Hex } from "viem";
import type { Layer4GateConfig } from "../config/layer4-config.js";
import {
  defaultDryRun,
  isProductionEnv,
  resolveLayer4Config,
} from "../config/resolve-config.js";
import { hashJsonPayload } from "../crypto/hash.js";
import { resolveExecutionPrivateKey } from "../crypto/mock-wallet.js";
import { Layer4GateError } from "../errors/gate-errors.js";
import { gate0Preflight } from "../gates/g0-preflight.js";
import { runTxBuilderGate } from "../gates/g1-tx-build.js";
import { runNonceGate } from "../gates/g2-nonce.js";
import { runMevRelayGate } from "../gates/g3-mev.js";
import { runSafeRelayGate } from "../gates/g4-safe.js";
import { runBroadcastGate } from "../gates/g5-broadcast.js";
import { gate6Orchestrate } from "../gates/g6-orchestrate.js";
import { selectMevRoute } from "../modules/mev-relay.js";
import { NonceManager } from "../modules/nonce-manager.js";
import {
  broadcastTransaction,
  createExecutionClients,
  getSignerAddress,
} from "../modules/network-gateway.js";
import { evaluateSafePath } from "../modules/safe-relay.js";
import {
  buildApprovalRequests,
  buildTransactionsFromPlan,
  preflightSimulate,
} from "../modules/tx-builder.js";
import { resolveNetwork, resolveRpcUrl } from "../registry/network-registry.js";
import { parseLayer4Request } from "../validation/request-schema.js";
import type {
  ExecutionStepReceipt,
  ExecutionSubsystemId,
  GateResult,
  Layer4Request,
  Layer4Response,
  NonceStatusUpdate,
  RoutingDecision,
  SubsystemMetrics,
} from "../types/index.js";

export interface Layer4PipelineOptions {
  config?: Partial<Layer4GateConfig>;
  nonceManager?: NonceManager;
}

export class Layer4Pipeline {
  private readonly config: Layer4GateConfig;
  private readonly nonce: NonceManager;

  constructor(opts: Layer4PipelineOptions = {}) {
    this.config = resolveLayer4Config(opts.config);
    this.nonce = opts.nonceManager ?? new NonceManager();
  }

  async execute(raw: Layer4Request | unknown): Promise<Layer4Response> {
    const pre = raw as Layer4Request;
    if (pre?.signedBundle?.readyForExecution === false) {
      return this.haltEarly("L3_NOT_READY", "L3 bundle not ready for execution");
    }

    const req = parseLayer4Request(raw) as Layer4Request;
    const requestId = randomUUID();
    const started = Date.now();
    const gateResults: GateResult[] = [];
    const errors: NonNullable<Layer4Response["errors"]> = [];
    const subsystemMetrics: Record<ExecutionSubsystemId, SubsystemMetrics> = {
      builder: { durationMs: 0, status: "healthy" },
      nonce: { durationMs: 0, status: "healthy" },
      mev: { durationMs: 0, status: "healthy" },
      safe: { durationMs: 0, status: "healthy" },
      transport: { durationMs: 0, status: "healthy" },
    };

    const track = (id: ExecutionSubsystemId, ms: number, ok: boolean) => {
      subsystemMetrics[id] = { durationMs: ms, status: ok ? "healthy" : "degraded" };
    };

    const bundle = req.signedBundle;
    const network = resolveNetwork(bundle.chainId);
    if (!network) {
      return this.haltEarly("CHAIN_UNSUPPORTED", `chainId ${bundle.chainId}`);
    }

    const dryRun = req.dryRun ?? defaultDryRun(this.config);
    const liveMode = this.config.gate5.liveBroadcast && !dryRun;

    try {
      const t0 = Date.now();
      const g0 = gate0Preflight(this.config, bundle);
      gateResults.push(...g0);
      track("builder", Date.now() - t0, g0.every((g) => g.passed));

      let pk: Hex;
      try {
        pk = resolveExecutionPrivateKey(
          liveMode || isProductionEnv() ? { allowMockFallback: false } : {}
        );
      } catch {
        throw new Layer4GateError(
          "EXEC-ENV",
          "EXECUTION_PRIVATE_KEY must be 0x + 64 hex digits (32 bytes)",
          "EXEC-GATE-00"
        );
      }
      const account = req.account
        ? getAddress(req.account)
        : getSignerAddress(pk);

      const t1 = Date.now();
      const built = buildTransactionsFromPlan(bundle.validatedPlan, bundle.chainId);
      const rpc = resolveRpcUrl(network);
      const mevTolerance = req.mevToleranceEth ?? this.config.gate3.mevPrivateThresholdEth;
      const sandwich = req.mevSandwichRisk ?? "low";
      const riskFlags: string[] =
        sandwich === "high" ? ["mev_high"] : sandwich === "medium" ? ["mev_medium"] : [];

      const trustL2Sim =
        bundle.validatedPlan.metadata.simulationMode === "deterministic" ||
        bundle.validatedPlan.metadata.simulationMode === "fork";

      const simResults = [];
      if (rpc && !trustL2Sim) {
        const route0 = selectMevRoute({
          network,
          stepIndex: 0,
          sandwichRisk: sandwich,
          mevToleranceEth: mevTolerance,
        });
        const { public: client } = createExecutionClients(network, route0.route, pk);
        for (const tx of built) {
          simResults.push(
            await preflightSimulate(client, account, tx, this.config.gate1.maxGasPerStep)
          );
        }
      } else {
        for (const tx of built) {
          simResults.push({ success: true, gas: tx.gas });
        }
      }

      const approvals = buildApprovalRequests(built, simResults, riskFlags);
      const g1 = runTxBuilderGate(this.config.gate1, approvals, req.gasBudgetWei);
      gateResults.push(g1);
      track("builder", Date.now() - t1, g1.passed);

      const routes: RoutingDecision[] = built.map((tx) =>
        selectMevRoute({
          network,
          stepIndex: tx.stepIndex,
          sandwichRisk: sandwich,
          mevToleranceEth: mevTolerance,
        })
      );
      const g3 = runMevRelayGate(routes);
      gateResults.push(g3);
      track("mev", 0, g3.passed);

      const safeStatus = evaluateSafePath(
        req.txValueUsd ?? 0,
        this.config.gate4.valueThresholdUsd,
        bundle
      );
      const g4 = runSafeRelayGate(safeStatus);
      gateResults.push(g4);
      track("safe", 0, g4.passed);

      const nonceUpdates: NonceStatusUpdate[] = [];
      const receipts: ExecutionStepReceipt[] = [];
      const t2 = Date.now();

      let publicClient;
      let walletClient;
      if (rpc && liveMode) {
        const primaryRoute = routes[0]!.route;
        const clients = createExecutionClients(network, primaryRoute, pk);
        publicClient = clients.public;
        walletClient = clients.wallet;
        await this.nonce.syncFromChain(publicClient, bundle.chainId, account);
      }

      for (let i = 0; i < built.length; i++) {
        const tx = built[i]!;
        const route = routes[i]!;
        let nonce = 0;
        try {
          if (publicClient && liveMode) {
            nonce = await this.nonce.acquire(
              publicClient,
              bundle.chainId,
              account,
              this.config.gate2.maxInFlight
            );
          }
        } catch (e) {
          throw new Layer4GateError(
            "EXEC-002",
            (e as Error).message,
            "EXEC-GATE-02"
          );
        }

        nonceUpdates.push({
          stepIndex: tx.stepIndex,
          nonce,
          status: dryRun ? "dry_run" : "queued",
        });

        try {
          const result =
            liveMode && walletClient
              ? await broadcastTransaction(walletClient, tx, nonce, false)
              : {
                  txHash: hashJsonPayload({ dry: true, step: tx.stepIndex }) as Hex,
                  status: "dry_run" as const,
                };

          this.nonce.mark(
            bundle.chainId,
            account,
            nonce,
            dryRun ? "dry_run" : "pending",
            result.txHash
          );

          receipts.push({
            stepIndex: tx.stepIndex,
            txHash: result.txHash,
            status: result.status,
            nonce,
            route: route.route,
          });
        } catch (e) {
          receipts.push({
            stepIndex: tx.stepIndex,
            txHash: `0x${"fail".repeat(32)}` as Hex,
            status: "failed",
            nonce,
            route: route.route,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }

      const stuck = publicClient
        ? this.nonce.detectStuck(
            bundle.chainId,
            account,
            this.config.gate2.stuckTimeoutMs
          )
        : [];
      const g2 = runNonceGate(this.config.gate2, nonceUpdates, stuck);
      gateResults.push(g2);
      track("nonce", Date.now() - t2, g2.passed);

      const g5 = runBroadcastGate(receipts, dryRun, liveMode);
      gateResults.push(g5);
      track("transport", 0, g5.passed);

      const g0Hash = hashJsonPayload(g0) as Hex;
      const g1Hash = hashJsonPayload(g1) as Hex;
      const g2Hash = hashJsonPayload(g2) as Hex;
      const g3Hash = hashJsonPayload(g3) as Hex;
      const g4Hash = hashJsonPayload(g4) as Hex;
      const g5Hash = hashJsonPayload(g5) as Hex;

      const blocking = new Set([
        "EXEC-GATE-00",
        "EXEC-GATE-01",
        "EXEC-GATE-02",
        "EXEC-GATE-03",
        "EXEC-GATE-04",
        "EXEC-GATE-05",
      ]);
      const overallPassed = gateResults
        .filter((g) => blocking.has(g.gateId))
        .every((g) => g.passed);

      const { executionBundle } = gate6Orchestrate({
        network,
        dryRun,
        account,
        liveMode,
        bundle,
        approvals,
        routing: routes,
        nonceUpdates,
        safe: safeStatus,
        receipts,
        gateHashes: {
          g0: g0Hash,
          g1: g1Hash,
          g2: g2Hash,
          g3: g3Hash,
          g4: g4Hash,
          g5: g5Hash,
        },
      });

      if (!overallPassed) {
        for (const g of gateResults.filter((r) => !r.passed)) {
          for (const v of g.violations) {
            errors.push({ code: "GATE_VIOLATION", message: v, gate: g.gateId });
          }
        }
      }

      return {
        requestId,
        executed: overallPassed,
        dryRun,
        ...(overallPassed ? { executionBundle } : {}),
        gateResults,
        overallPassed,
        ...(errors.length ? { errors } : {}),
        subsystemMetrics,
        totalDurationMs: Date.now() - started,
      };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (e instanceof Layer4GateError) {
        errors.push({ code: e.code, message: e.message, gate: e.gateId });
      } else {
        errors.push({ code: "EXEC_PIPELINE", message });
      }
      return {
        requestId,
        executed: false,
        dryRun,
        gateResults,
        overallPassed: false,
        errors,
        subsystemMetrics,
        totalDurationMs: Date.now() - started,
      };
    }
  }

  private haltEarly(code: string, message: string): Layer4Response {
    return {
      requestId: randomUUID(),
      executed: false,
      dryRun: true,
      gateResults: [],
      overallPassed: false,
      errors: [{ code, message }],
      subsystemMetrics: {
        builder: { durationMs: 0, status: "offline" },
        nonce: { durationMs: 0, status: "offline" },
        mev: { durationMs: 0, status: "offline" },
        safe: { durationMs: 0, status: "offline" },
        transport: { durationMs: 0, status: "offline" },
      },
      totalDurationMs: 0,
    };
  }
}
