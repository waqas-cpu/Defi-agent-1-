import { randomUUID } from "node:crypto";
import type { Layer3GateConfig } from "../config/layer3-config.js";
import { isProductionEnv, resolveLayer3Config } from "../config/resolve-config.js";
import { appendSignAudit } from "../audit/sign-audit-log.js";
import { hashJsonPayload } from "../crypto/hash.js";
import { hexToBytes } from "../crypto/encoding.js";
import { Layer3GateError } from "../errors/gate-errors.js";
import { gate0Preflight } from "../gates/g0-preflight.js";
import { runDilithiumKeyGenGate, runDilithiumTxSignGate } from "../gates/g1-dilithium.js";
import { runKyberDecapsGate, runKyberKEMGate } from "../gates/g2-kyber.js";
import { runSPHINCSDeployGate } from "../gates/g3-sphincs.js";
import { runZKCircuitGate } from "../gates/g4-zk.js";
import { runSafeGuardianGate } from "../gates/g5-safe-guardian.js";
import {
  gate6Orchestrate,
  recommendedAction,
  scoreQuantumReadiness,
} from "../gates/g6-orchestrate.js";
import { buildChannelProof } from "../modules/kyber-channel.js";
import { signValidatedPlan, verifyBoundMessage } from "../modules/dilithium-signer.js";
import { signDeploymentBytecode } from "../modules/sphincs-deployer.js";
import { generateComplianceProof } from "../modules/zk-compliance.js";
import { CryptoOrchestrator } from "../modules/crypto-orchestrator.js";
import { parseLayer3Request } from "../validation/request-schema.js";
import type {
  GateResult,
  Layer3Request,
  Layer3Response,
  PqcSubsystemId,
  SubsystemMetrics,
} from "../types/index.js";
import type { Hex } from "viem";

export interface Layer3PipelineOptions {
  config?: Partial<Layer3GateConfig>;
  orchestrator?: CryptoOrchestrator;
}

export class Layer3Pipeline {
  private readonly config: Layer3GateConfig;
  private readonly co: CryptoOrchestrator;

  constructor(opts: Layer3PipelineOptions = {}) {
    this.config = resolveLayer3Config(opts.config);
    this.co = opts.orchestrator ?? new CryptoOrchestrator(this.config);
  }

  async sign(raw: Layer3Request | unknown): Promise<Layer3Response> {
    const requestId = randomUUID();
    const started = Date.now();
    const gateResults: GateResult[] = [];
    const errors: NonNullable<Layer3Response["errors"]> = [];
    const subsystemMetrics: Record<PqcSubsystemId, SubsystemMetrics> = {
      tss: { durationMs: 0, status: "healthy" },
      sce: { durationMs: 0, status: "healthy" },
      dsv: { durationMs: 0, status: "healthy" },
      zce: { durationMs: 0, status: "healthy" },
      co: { durationMs: 0, status: "healthy" },
    };

    const track = (id: PqcSubsystemId, ms: number, ok: boolean) => {
      subsystemMetrics[id] = { durationMs: ms, status: ok ? "healthy" : "degraded" };
    };

    const pre = raw as Layer3Request;
    if (pre?.layer2?.readyForSigning === false || !pre?.layer2?.validatedPlan) {
      return {
        requestId,
        readyForExecution: false,
        gateResults: [],
        overallPassed: false,
        recommendedAction: "halt",
        quantumReadinessScore: 0,
        subsystemMetrics,
        errors: [{ code: "L2_NOT_READY", message: "Layer 2 handoff not ready for signing" }],
        totalDurationMs: Date.now() - started,
      };
    }

    const req = parseLayer3Request(raw) as Layer3Request;

    if (isProductionEnv() && !req.complianceInputs) {
      return {
        requestId,
        readyForExecution: false,
        gateResults: [],
        overallPassed: false,
        recommendedAction: "halt",
        quantumReadinessScore: 0,
        subsystemMetrics,
        errors: [
          {
            code: "COMPLIANCE_INPUTS_REQUIRED",
            message: "complianceInputs required when PQC_ENV=production",
            gate: "PQC-GATE-04",
          },
        ],
        totalDurationMs: Date.now() - started,
      };
    }

    const plan = req.layer2.validatedPlan;
    const runSphincsDeploy =
      Boolean(req.deployBytecode && req.deployBytecode.length >= 100) &&
      !this.config.skipSphincsAttestation &&
      process.env.PQC_FAST_MODE !== "1";

    try {
      const t0 = Date.now();
      const g0 = gate0Preflight(this.config);
      gateResults.push(...g0);
      track("co", Date.now() - t0, g0.every((r) => r.passed));

      const tCo = Date.now();
      await this.co.ensureKeyMaterial();
      const keys = this.co.getBytes();
      track("co", Date.now() - tCo, true);

      const t1 = Date.now();
      const g1Key = await runDilithiumKeyGenGate();
      gateResults.push(g1Key);
      track("tss", Date.now() - t1, g1Key.passed);

      const planHash = hashJsonPayload(plan) as Hex;
      const g1Sign = runDilithiumTxSignGate(this.config.gate1, {
        planHash,
        chainId: req.chainId,
        txValueUsd: req.txValueUsd ?? 0,
      });
      gateResults.push(g1Sign);

      const tSign = Date.now();
      const dilithium = signValidatedPlan(
        keys.dilithium.secretKey,
        keys.dilithium.publicKey,
        planHash,
        req.chainId
      );
      const sigBytes = hexToBytes(dilithium.value);
      if (
        !verifyBoundMessage(keys.dilithium.publicKey, dilithium.txBoundHash, sigBytes)
      ) {
        throw new Layer3GateError(
          "PQC-001",
          "Post-sign ML-DSA-65 verification failed",
          "PQC-GATE-01"
        );
      }
      track("tss", Date.now() - tSign, true);

      const g0Hash = hashJsonPayload(g0) as Hex;
      const g1Hash = hashJsonPayload({ g1Key, g1Sign, dilithium }) as Hex;

      const t2 = Date.now();
      const g2 = runKyberKEMGate(this.config.gate2, keys.kyber.publicKey, "defi-agent-v1");
      gateResults.push(g2);
      const kyber =
        req.encryptPayload !== false
          ? buildChannelProof(keys.kyber.publicKey, "defi-agent-v1")
          : undefined;
      if (kyber && g2.passed) {
        const ct = Uint8Array.from(Buffer.from(kyber.ciphertext, "hex"));
        const g2d = runKyberDecapsGate(keys.kyber.secretKey, ct, "defi-agent-v1");
        gateResults.push(g2d);
      }
      track("sce", Date.now() - t2, g2.passed);
      const g2Hash = hashJsonPayload({ g2, kyber }) as Hex;

      const t3 = Date.now();
      let g3Hash: Hex;
      let sphincs: Awaited<ReturnType<typeof signDeploymentBytecode>> | undefined;
      if (!runSphincsDeploy) {
        g3Hash = hashJsonPayload({ skipped: true, reason: "no_deploy_bytecode" }) as Hex;
        gateResults.push({
          gateId: "PQC-GATE-03",
          passed: true,
          severity: "INFO",
          violations: [],
          metadata: { skipped: true, deployOnly: true },
          timestamp: Date.now(),
        });
        track("dsv", Date.now() - t3, true);
      } else {
        const deployBytecode = req.deployBytecode as Hex;
        const g3 = runSPHINCSDeployGate(this.config.gate3, {
          deployBytecode,
          secretKey: keys.sphincs.secretKey,
          publicKey: keys.sphincs.publicKey,
          expectedLifetimeYears: req.expectedLifetimeYears ?? 15,
        });
        gateResults.push(g3);
        sphincs = g3.passed
          ? signDeploymentBytecode(
              keys.sphincs.secretKey,
              deployBytecode,
              req.expectedLifetimeYears ?? 15
            )
          : undefined;
        track("dsv", Date.now() - t3, g3.passed);
        g3Hash = hashJsonPayload(g3) as Hex;
      }

      const t4 = Date.now();
      const compliance = req.complianceInputs ?? {
        positionSize: 1000n,
        riskThreshold: 5000n,
        maxSlippageBps: 30n,
      };
      const g4 = await runZKCircuitGate(this.config.gate4, compliance);
      gateResults.push(g4);
      const zk = g4.passed
        ? await generateComplianceProof(compliance, this.config.gate4.mockZk)
        : undefined;
      track("zce", Date.now() - t4, g4.passed);
      const g4Hash = hashJsonPayload(g4) as Hex;

      const t5 = Date.now();
      const g5Ctx = {
        txValueUsd: req.txValueUsd ?? 0,
        planHash,
        chainId: req.chainId,
        guardianSignatures: req.guardianSignatures ?? {},
      };
      const g5 = runSafeGuardianGate(
        this.config.gate5,
        req.txValueUsd && req.txValueUsd > this.config.gate5.valueThresholdUsd
          ? {
              ...g5Ctx,
              guardianPublicKeys: Object.fromEntries(
                Object.keys(req.guardianSignatures ?? {}).map((addr) => [
                  addr,
                  keys.dilithium.publicKey,
                ])
              ),
            }
          : g5Ctx
      );
      gateResults.push(g5);
      track("tss", Date.now() - t5, g5.passed);
      const g5Hash = hashJsonPayload(g5) as Hex;

      const readiness = scoreQuantumReadiness(gateResults);
      const action = recommendedAction(gateResults);
      const blockingGateIds = new Set([
        "PQC-GATE-00",
        "PQC-GATE-01",
        "PQC-GATE-02",
        "PQC-GATE-02-DECAPS",
        "PQC-GATE-04",
        "PQC-GATE-05",
      ]);
      const blocking = gateResults.some(
        (g) => !g.passed && blockingGateIds.has(g.gateId)
      );

      const threshold = parseInt(process.env.PQC_SAFE_THRESHOLD || "2", 10);
      const guardians = (process.env.PQC_SAFE_GUARDIANS || "").split(",").filter(Boolean);

      const { signedBundle } = gate6Orchestrate({
        chainId: req.chainId,
        validatedPlan: plan,
        dilithium,
        gateHashes: {
          g0: g0Hash,
          g1: g1Hash,
          g2: g2Hash,
          g3: g3Hash,
          g4: g4Hash,
          g5: g5Hash,
        },
        ...(kyber ? { kyber } : {}),
        ...(sphincs ? { sphincs } : {}),
        ...(zk ? { zk } : {}),
        safe: {
          threshold,
          guardians,
          signaturesCollected: Object.keys(req.guardianSignatures ?? {}).length,
          passed: g5.passed,
        },
        cryptoSuite: this.config.gate6.cryptoSuite,
        quantumReadinessScore: readiness,
      });

      const overallPassed = !blocking && action === "proceed";

      if (!overallPassed) {
        for (const g of gateResults.filter((r) => !r.passed)) {
          for (const v of g.violations) {
            errors.push({ code: "GATE_VIOLATION", message: v, gate: g.gateId });
          }
        }
      }

      const response: Layer3Response = {
        requestId,
        readyForExecution: overallPassed,
        ...(overallPassed ? { signedBundle } : {}),
        gateResults,
        overallPassed,
        recommendedAction: action,
        quantumReadinessScore: readiness,
        subsystemMetrics,
        ...(errors.length ? { errors } : {}),
        totalDurationMs: Date.now() - started,
      };

      if (overallPassed) {
        await appendSignAudit(response, req.chainId);
      }

      return response;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (e instanceof Layer3GateError) {
        errors.push({ code: e.code, message: e.message, gate: e.gateId });
      } else {
        errors.push({ code: "PQC_PIPELINE", message });
      }
      return {
        requestId,
        readyForExecution: false,
        gateResults,
        overallPassed: false,
        recommendedAction: "halt",
        quantumReadinessScore: scoreQuantumReadiness(gateResults),
        subsystemMetrics,
        errors,
        totalDurationMs: Date.now() - started,
      };
    }
  }

  async health() {
    return this.co.health();
  }
}
