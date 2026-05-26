export type {
  Layer1Request,
  Layer1Response,
  SubsystemId,
  SubsystemStatus,
  SubsystemMetrics,
  LatencyMetrics,
  Layer1LogEntry,
  AgentBundle,
  ExecutionPreview,
  RiskViolation,
  RiskProfile,
  MarketContext,
  DeFiAction,
  ActionPlan,
  ReasoningStep,
  ToolCallRecord,
} from "./types/index.js";
export type { ActionSchemaType } from "./schema/action-schema.js";
export { actionTreeSchema, assertAcyclic } from "./schema/action-schema.js";
export { defaultLayer1Config, confidenceForPreset, SubsystemLatencyTracker } from "./config/layer1-config.js";
export type { Layer1GateConfig, G4FeedConfig, ConfidencePreset } from "./config/layer1-config.js";
export { MarketIntelligenceService } from "./market/market-intelligence.js";
export { createDevMarketStub } from "./market/dev-market-stub.js";
export type { G4Snapshot, PriceReading } from "./market/market-intelligence.js";
export { StructuredLogger } from "./logging/structured-logger.js";
export type { LogListener } from "./logging/structured-logger.js";
export { Layer1Pipeline, type Layer1PipelineOptions } from "./pipeline/layer1-pipeline.js";
export { Layer1GateError } from "./errors/gate-errors.js";
export type { GateErrorCode } from "./errors/gate-errors.js";
export { gate1NlIngest } from "./gates/g1-nl-ingest.js";
export type { G1NLInput, G1NLOutput } from "./gates/g1-nl-ingest.js";
export { gate2IntentValidate } from "./gates/g2-intent-validate.js";
export type { G2ValidationInput, G2ValidationOutput } from "./gates/g2-intent-validate.js";
export { gate3Reason } from "./gates/g3-reason.js";
export type { G3ReasonInput, G3ReasonOutput } from "./gates/g3-reason.js";
export { gate4MarketFeeds } from "./gates/g4-market-gate.js";
export type { G4MarketInput, G4MarketOutput } from "./gates/g4-market-gate.js";
export { createChainlinkEthUsdReader, chainlinkFromEnv } from "./market/chainlink-feed.js";
export type { ChainlinkPriceReader } from "./market/chainlink-feed.js";
export { gate5RiskAssess } from "./gates/g5-risk-gate.js";
export type { G5RiskInput, G5RiskOutput } from "./gates/g5-risk-gate.js";
export { gate6Orchestrate } from "./gates/g6-orchestrate.js";
export type { G6OrchestrationInput, G6OrchestrationOutput } from "./gates/g6-orchestrate.js";
export { hashJsonPayload, hashConcat } from "./crypto/hash.js";
export { sanitizeStrategyText } from "./sanitize/prompt-sanitize.js";

import { Layer1Pipeline, type Layer1PipelineOptions } from "./pipeline/layer1-pipeline.js";
import type { Layer1Request, Layer1Response } from "./types/index.js";

export async function processLayer1(
  opts: Layer1PipelineOptions,
  req: Layer1Request
): Promise<Layer1Response> {
  const pipeline = new Layer1Pipeline(opts);
  return pipeline.process(req);
}
