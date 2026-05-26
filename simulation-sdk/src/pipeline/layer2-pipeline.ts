import { randomUUID } from "node:crypto";
import { defaultLayer2Config, type Layer2GateConfig } from "../config/layer2-config.js";
import { Layer2GateError } from "../errors/gate-errors.js";
import { gate5SimValidate } from "../gates/g5-validate.js";
import { gate6SimOrchestrate } from "../gates/g6-orchestrate.js";
import { ForkStateManager } from "../modules/fork-state-manager.js";
import { GasOracle } from "../modules/gas-oracle.js";
import { MevScanner } from "../modules/mev-scanner.js";
import { TraceAnalyzer } from "../modules/trace-analyzer.js";
import { encodeSimulationStep } from "../modules/tx-encoder.js";
import { notifySimulationResult } from "../notify/alert-notify.js";
import type {
  Layer2Request,
  Layer2Response,
  SimulationSubsystemId,
  SubsystemMetrics,
} from "../types/index.js";

function mergeConfig(partial?: Partial<Layer2GateConfig>): Layer2GateConfig {
  if (!partial) return defaultLayer2Config;
  return {
    ...defaultLayer2Config,
    ...partial,
    gate1: { ...defaultLayer2Config.gate1, ...partial.gate1 },
    gate2: { ...defaultLayer2Config.gate2, ...partial.gate2 },
    gate3: { ...defaultLayer2Config.gate3, ...partial.gate3 },
    gate4: { ...defaultLayer2Config.gate4, ...partial.gate4 },
    gate5: { ...defaultLayer2Config.gate5, ...partial.gate5 },
    gate6: { ...defaultLayer2Config.gate6, ...partial.gate6 },
  };
}

export interface Layer2PipelineOptions {
  config?: Partial<Layer2GateConfig>;
  forkManager?: ForkStateManager;
  traceAnalyzer?: TraceAnalyzer;
  gasOracle?: GasOracle;
  mevScanner?: MevScanner;
}

export class Layer2Pipeline {
  private readonly config: Layer2GateConfig;
  private readonly fork: ForkStateManager;
  private readonly trace: TraceAnalyzer;
  private readonly gas: GasOracle;
  private readonly mev: MevScanner;

  constructor(opts: Layer2PipelineOptions = {}) {
    this.config = mergeConfig(opts.config);
    this.fork = opts.forkManager ?? new ForkStateManager(this.config.gate1);
    this.trace = opts.traceAnalyzer ?? new TraceAnalyzer(this.config.gate2);
    this.gas = opts.gasOracle ?? new GasOracle(this.config.gate3);
    this.mev = opts.mevScanner ?? new MevScanner(this.config.gate4);
  }

  async simulate(req: Layer2Request): Promise<Layer2Response> {
    const requestId = randomUUID();
    const started = Date.now();
    const errors: NonNullable<Layer2Response["errors"]> = [];
    const subsystemMetrics: Record<SimulationSubsystemId, SubsystemMetrics> = {
      fork: { durationMs: 0, status: "healthy" },
      trace: { durationMs: 0, status: "healthy" },
      gas: { durationMs: 0, status: "healthy" },
      mev: { durationMs: 0, status: "healthy" },
    };

    const track = (id: SimulationSubsystemId, ms: number, ok: boolean) => {
      subsystemMetrics[id] = { durationMs: ms, status: ok ? "healthy" : "degraded" };
    };

    try {
      const tFork = Date.now();
      const g1 = await this.fork.setup({
        chainId: req.agentBundle.metadata.chainId,
        ...(req.network ? { network: req.network } : {}),
        ...(req.account ? { account: req.account } : {}),
        ...(req.forkBlockNumber !== undefined ? { forkBlockNumber: req.forkBlockNumber } : {}),
        ...(req.forceMode ? { forceMode: req.forceMode } : {}),
      });
      track("fork", Date.now() - tFork, g1.context.mode !== "deterministic" || true);

      const steps = req.agentBundle.plan.steps;
      const encodedTxs = steps.map((s, i) => encodeSimulationStep(g1.context, s, i));

      const tTrace = Date.now();
      const g2 = await this.trace.simulate({
        context: g1.context,
        client: g1.client,
        steps,
      });
      track("trace", Date.now() - tTrace, g2.allSucceeded);

      const tGas = Date.now();
      const g3 = this.gas.estimate({
        traces: g2.results,
        encodedTxs,
        ...(req.gasBudgetWei !== undefined ? { gasBudgetWei: req.gasBudgetWei } : {}),
      });
      track("gas", Date.now() - tGas, g3.estimate.withinBudget);

      const tMev = Date.now();
      const g4 = this.mev.scan({
        steps,
        traces: g2.results,
        ...(req.mevToleranceEth !== undefined ? { mevToleranceEth: req.mevToleranceEth } : {}),
      });
      track("mev", Date.now() - tMev, g4.report.withinTolerance);

      let g5Passed = true;
      let g5Hash = g3.gate3Hash;
      try {
        const g5 = gate5SimValidate(this.config.gate5, {
          traces: g2.results,
          gas: g3.estimate,
          mev: g4.report,
        });
        g5Passed = g5.passed;
        g5Hash = g5.gate5Hash;
        if (!g5.passed) {
          for (const f of g5.failures) {
            errors.push({ code: "G5-VALIDATE", message: f, gate: "G5" });
          }
        }
      } catch (e) {
        g5Passed = false;
        const msg = e instanceof Error ? e.message : String(e);
        errors.push({
          code: e instanceof Layer2GateError ? e.code : "G5-VALIDATE",
          message: msg,
          gate: "G5",
        });
        track("trace", subsystemMetrics.trace.durationMs, false);
      }

      const readyForSigning =
        g5Passed && g2.allSucceeded && g3.estimate.withinBudget && g4.report.withinTolerance;

      let validatedPlan: Layer2Response["validatedPlan"];
      let gateHashes: Layer2Response["gateHashes"] = {
        g1: g1.gate1Hash,
        g2: g2.gate2Hash,
        g3: g3.gate3Hash,
        g4: g4.gate4Hash,
        g5: g5Hash,
      };

      if (readyForSigning) {
        const g6 = gate6SimOrchestrate({
          network: g1.context.network,
          mode: g1.context.mode,
          agentBundle: req.agentBundle,
          traces: g2.results,
          encodedTxs,
          gas: g3.estimate,
          mev: g4.report,
          proofs: {
            g1: g1.gate1Hash,
            g2: g2.gate2Hash,
            g3: g3.gate3Hash,
            g4: g4.gate4Hash,
            g5: g5Hash,
          },
          ...(g1.context.forkBlockNumber !== undefined
            ? { forkBlockNumber: g1.context.forkBlockNumber }
            : {}),
        });
        validatedPlan = g6.validatedPlan;
        gateHashes = { ...gateHashes, g6: g6.bundleHash };
      } else {
        if (!g2.allSucceeded) {
          for (const t of g2.results.filter((r) => !r.success)) {
            errors.push({
              code: "G2-REVERT",
              message: t.revertReason ?? "Simulation reverted",
              gate: "G2",
              stepIndex: t.stepIndex,
            });
          }
        }
        if (!g3.estimate.withinBudget) {
          errors.push({ code: "G3-GAS", message: "Gas budget exceeded", gate: "G3" });
        }
        if (!g4.report.withinTolerance) {
          errors.push({ code: "G4-MEV", message: "MEV tolerance exceeded", gate: "G4" });
        }
      }

      const response: Layer2Response = {
        requestId,
        readyForSigning,
        simulationMode: g1.context.mode,
        network: g1.context.network,
        traceResults: g2.results,
        gasEstimate: g3.estimate,
        mevReport: g4.report,
        gateHashes,
        subsystemMetrics,
        totalDurationMs: Date.now() - started,
      };
      if (g1.context.forkBlockNumber !== undefined) {
        response.forkBlockNumber = g1.context.forkBlockNumber;
      }
      if (validatedPlan !== undefined) response.validatedPlan = validatedPlan;
      if (errors.length > 0) response.errors = errors;

      void notifySimulationResult({
        readyForSigning,
        network: g1.context.network,
        mode: g1.context.mode,
        requestId,
      });

      return response;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        requestId,
        readyForSigning: false,
        simulationMode: req.forceMode ?? "deterministic",
        network: req.network ?? this.config.gate1.defaultNetwork,
        traceResults: [],
        gasEstimate: {
          l2Gas: 0n,
          l2CostWei: 0n,
          l1DataCostWei: 0n,
          blobCostWei: 0n,
          totalWei: 0n,
          withinBudget: false,
          suggestions: [],
        },
        mevReport: {
          sandwichRisk: "high",
          attackerProfitEth: 0,
          routeRecommendation: "public_rpc",
          withinTolerance: false,
        },
        gateHashes: {
          g1: `0x${"0".repeat(64)}`,
          g2: `0x${"0".repeat(64)}`,
          g3: `0x${"0".repeat(64)}`,
          g4: `0x${"0".repeat(64)}`,
          g5: `0x${"0".repeat(64)}`,
        },
        subsystemMetrics,
        totalDurationMs: Date.now() - started,
        errors: [
          {
            code: e instanceof Layer2GateError ? e.code : "UNKNOWN",
            message: msg,
            ...(e instanceof Layer2GateError ? { gate: e.gate } : {}),
          },
        ],
      };
    }
  }
}

export async function processLayer2(
  opts: Layer2PipelineOptions,
  req: Layer2Request
): Promise<Layer2Response> {
  return new Layer2Pipeline(opts).simulate(req);
}
