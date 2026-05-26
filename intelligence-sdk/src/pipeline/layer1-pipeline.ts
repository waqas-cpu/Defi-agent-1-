import { randomUUID } from "node:crypto";
import Groq from "groq-sdk";
import { defaultLayer1Config, SubsystemLatencyTracker, type Layer1GateConfig } from "../config/layer1-config.js";
import { StructuredLogger } from "../logging/structured-logger.js";
import { MarketIntelligenceService } from "../market/market-intelligence.js";
import { chainlinkFromEnv } from "../market/chainlink-feed.js";
import { gate4MarketFeeds } from "../gates/g4-market-gate.js";
import { gate1NlIngest, type G1NLInput } from "../gates/g1-nl-ingest.js";
import { gate2IntentValidate } from "../gates/g2-intent-validate.js";
import { gate3Reason } from "../gates/g3-reason.js";
import { gate5RiskAssess } from "../gates/g5-risk-gate.js";
import { gate6Orchestrate } from "../gates/g6-orchestrate.js";
import type { Layer1Request, Layer1Response, SubsystemId, SubsystemMetrics } from "../types/index.js";
import { Layer1GateError } from "../errors/gate-errors.js";

function mergeConfig(partial?: Partial<Layer1GateConfig>): Layer1GateConfig {
  if (!partial) return defaultLayer1Config;
  return {
    ...defaultLayer1Config,
    ...partial,
    gate1: { ...defaultLayer1Config.gate1, ...partial.gate1 },
    gate3: { ...defaultLayer1Config.gate3, ...partial.gate3, models: { ...defaultLayer1Config.gate3.models, ...partial.gate3?.models } },
    gate4: { ...defaultLayer1Config.gate4, ...partial.gate4 },
    gate5: { ...defaultLayer1Config.gate5, ...partial.gate5 },
    gate6: { ...defaultLayer1Config.gate6, ...partial.gate6 },
  };
}

function riskLevel(
  status: "PASS" | "FAIL" | "CONDITIONAL",
  violations: { severity: string }[]
): "low" | "medium" | "high" | "critical" {
  if (status === "FAIL") return violations.some((v) => v.severity === "CRITICAL") ? "critical" : "high";
  if (status === "CONDITIONAL") return "medium";
  return "low";
}

export interface Layer1PipelineOptions {
  groqApiKey: string;
  config?: Partial<Layer1GateConfig>;
  market?: MarketIntelligenceService;
  logger?: StructuredLogger;
}

export class Layer1Pipeline {
  private readonly groq: Groq;
  private readonly config: Layer1GateConfig;
  private readonly market: MarketIntelligenceService;
  private readonly logger: StructuredLogger;
  readonly metrics: SubsystemLatencyTracker;

  constructor(opts: Layer1PipelineOptions) {
    this.groq = new Groq({ apiKey: opts.groqApiKey });
    this.config = mergeConfig(opts.config);
    if (opts.market) {
      this.market = opts.market;
    } else {
      const chainlinkEthFeed = chainlinkFromEnv();
      this.market = new MarketIntelligenceService(
        this.config.gate4,
        chainlinkEthFeed ? { chainlinkEthFeed } : undefined
      );
    }
    this.logger = opts.logger ?? new StructuredLogger();
    this.metrics = new SubsystemLatencyTracker();
  }

  /** Runs Gates 1→6 and returns the unified Layer 1 response contract. */
  async process(req: Layer1Request): Promise<Layer1Response> {
    const requestId = randomUUID();
    const started = Date.now();
    const confidenceThreshold = req.confidenceThreshold ?? this.config.gate3.confidenceThreshold;
    const errors: NonNullable<Layer1Response["errors"]> = [];
    const subsystemMetrics: Record<SubsystemId, SubsystemMetrics> = {
      nlp: { duration: 0, status: "healthy" },
      groq: { duration: 0, status: "healthy" },
      mkt: { duration: 0, status: "healthy" },
      risk: { duration: 0, status: "healthy" },
    };

    const track = (id: SubsystemId, ms: number, ok: boolean) => {
      this.metrics.record(id, ms, ok);
      subsystemMetrics[id] = {
        duration: ms,
        status: ok ? "healthy" : "degraded",
      };
    };

    try {
      const g1Input: G1NLInput = {
        strategyText: req.userStrategy,
        timestamp: new Date().toISOString(),
        actorId: req.actorId ?? "anon",
        ...(req.ideContext?.workspaceRoot
          ? {
              ideContext: {
                workspaceRoot: req.ideContext.workspaceRoot,
                ...(req.ideContext.activeFile ? { activeFile: req.ideContext.activeFile } : {}),
                ...(req.ideContext.lineRange ? { lineRange: req.ideContext.lineRange } : {}),
              },
            }
          : {}),
        ...(req.assetScope ? { assetScope: req.assetScope } : {}),
        ...(req.context?.userRiskProfile?.maxSlippage !== undefined
          ? { slippageTolerance: req.context.userRiskProfile.maxSlippage }
          : {}),
      };

      const tNlp = Date.now();
      const g1 = await gate1NlIngest(this.groq, this.config.gate1, g1Input, this.logger, requestId);
      track("nlp", Date.now() - tNlp, true);

      const g2 = gate2IntentValidate(
        { intent: g1.intent, gate1Hash: g1.gate1Hash },
        confidenceThreshold
      );

      const tMkt = Date.now();
      const assets = new Set<string>(["ETH"]);
      for (const a of g1.intent.actions) {
        if (/^[A-Z]{2,10}$/i.test(a.tokenIn)) assets.add(a.tokenIn.toUpperCase());
      }
      const g4 = await gate4MarketFeeds(
        this.market,
        this.config.gate4,
        { assets: [...assets] },
        this.logger,
        requestId
      );
      const snapshots = g4.snapshots;
      track("mkt", Date.now() - tMkt, g4.allWithinBudget);

      const tGroq = Date.now();
      const g3 = await gate3Reason(
        this.groq,
        this.config.gate3,
        this.market,
        {
          validatedIntent: g2.validatedIntent,
          gate2Attestation: g2.gate2Attestation,
          maxSteps: this.config.gate3.maxSteps,
          confidenceThreshold,
        },
        this.logger,
        requestId
      );
      track("groq", Date.now() - tGroq, g3.approved);

      let confidence = g3.confidence;
      if (!g4.allWithinBudget) {
        confidence = Math.max(0, confidence * 0.9);
      }

      const tRisk = Date.now();
      const walletAddress = (req.context?.walletAddress ?? "0x0000000000000000000000000000000000000000") as `0x${string}`;
      const walletState: {
        address: `0x${string}`;
        balances: Record<string, bigint>;
        aaveHealthFactor?: bigint;
      } = {
        address: walletAddress,
        balances: req.context?.balances ?? {},
      };
      if (req.context?.aaveHealthFactor !== undefined) {
        walletState.aaveHealthFactor = req.context.aaveHealthFactor;
      }

      const g5 = gate5RiskAssess(this.config.gate5, {
        actionPlan: g3.actionPlan,
        marketSnapshot: snapshots,
        walletState,
        confidence,
        confidenceThreshold,
        ...(req.context?.userRiskProfile ? { userProfile: req.context.userRiskProfile } : {}),
      });
      track("risk", Date.now() - tRisk, g5.status !== "FAIL");

      const readyForSimulation =
        g5.status !== "FAIL" && g3.approved && confidence >= confidenceThreshold;

      let agentBundle: Layer1Response["agentBundle"];
      let gateHashes: Layer1Response["gateHashes"];

      if (readyForSimulation) {
        const g6 = gate6Orchestrate({
          gate1Hash: g1.gate1Hash,
          gate2Attestation: g2.gate2Attestation,
          gate3Proof: g3.gate3Proof,
          riskSeal: g5.riskSeal,
          actionPlan: g3.actionPlan,
          reasoningTrace: g3.reasoningTrace,
          intent: g2.validatedIntent,
          actorId: req.actorId ?? "anon",
          ideSession: requestId,
          chainId: req.chainId ?? Number(process.env.DEFAULT_CHAIN_ID ?? 421614),
          includeReasoningTrace: this.config.gate6.includeReasoningTrace,
          confidence,
        });
        agentBundle = g6.agentBundle;
        gateHashes = {
          g1: g1.gate1Hash,
          g2: g2.gate2Attestation,
          g3: g3.gate3Proof,
          g4: g4.gate4Attestation,
          g5: g5.riskSeal,
          g6: g6.bundleHash,
        };
      } else {
        gateHashes = {
          g1: g1.gate1Hash,
          g2: g2.gate2Attestation,
          g3: g3.gate3Proof,
          g4: g4.gate4Attestation,
          g5: g5.riskSeal,
        };
        if (!g3.approved || confidence < confidenceThreshold) {
          errors.push({ code: "G3-LOW-CONFIDENCE", message: "Reasoner below confidence threshold", gate: "G3" });
        }
        if (g5.status === "FAIL") {
          errors.push({ code: "G5-BLOCK", message: "Risk gate blocked execution", gate: "G5" });
        }
      }

      const totalDuration = Date.now() - started;

      const response: Layer1Response = {
        requestId,
        actionPlan: g3.actionPlan.steps,
        confidence,
        riskAssessment: {
          level: riskLevel(g5.status, g5.violations),
          violations: g5.violations,
          overridable: g5.status !== "PASS",
        },
        reasoning: {
          steps: g3.reasoningTrace,
          toolCalls: g3.toolCalls,
          totalDuration,
        },
        subsystemMetrics,
        readyForSimulation,
        gateHashes,
      };
      if (agentBundle !== undefined) response.agentBundle = agentBundle;
      if (errors.length > 0) response.errors = errors;
      return response;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const code: string =
        e instanceof Layer1GateError
          ? e.code
          : msg.includes("G4")
            ? "G4-STALE"
            : "UNKNOWN";
      if (e instanceof Layer1GateError) {
        const id: SubsystemId = e.gate === "G1" ? "nlp" : e.gate === "G3" ? "groq" : e.gate === "G4" ? "mkt" : "risk";
        track(id, Date.now() - started, false);
      } else if (msg.includes("G4")) {
        track("mkt", Date.now() - started, false);
      }
      this.logger.child(requestId, "nlp").error("Layer1 pipeline error", e, { userStrategy: req.userStrategy });
      return {
        requestId,
        actionPlan: [],
        confidence: 0,
        riskAssessment: { level: "critical", violations: [], overridable: false },
        reasoning: { steps: [], toolCalls: [], totalDuration: Date.now() - started },
        subsystemMetrics,
        readyForSimulation: false,
        errors: [
          {
            code,
            message: msg,
            ...(e instanceof Layer1GateError ? { gate: e.gate } : {}),
          },
        ],
      };
    }
  }
}
