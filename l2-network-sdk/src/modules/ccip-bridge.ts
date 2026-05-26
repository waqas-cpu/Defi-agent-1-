import { encodeAbiParameters, getAddress, type Address, type Hex } from "viem";
import type { BridgeRouterType } from "../registry/chain-registry.js";
import type { L2NetworkGateConfig } from "../config/l2-network-config.js";

export interface BridgeValidationInput {
  intent: string;
  bridgeType?: BridgeRouterType;
  recipient?: Address;
  token?: Address;
  amount?: bigint;
  encodedPayload?: Hex;
  slaFastLiquidity?: boolean;
}

export interface BridgeValidationResult {
  router: BridgeRouterType;
  receiverEncoding?: Hex;
  feeToken?: Address;
  violations: string[];
}

/** Bridge selection matrix per spec (CCIP / CCTP / native / Across). */
export function selectBridgeRouter(input: BridgeValidationInput): BridgeRouterType {
  if (input.bridgeType) return input.bridgeType;
  if (input.slaFastLiquidity) return "across";
  if (input.token && input.intent === "bridge") return "cctp";
  if (input.intent === "withdraw_l1") return "native";
  return "ccip";
}

export function encodeCcipReceiver(recipient: Address): Hex {
  return encodeAbiParameters([{ type: "address" }], [getAddress(recipient)]);
}

export function validateBridgeGate(
  config: L2NetworkGateConfig["gate4"],
  input: BridgeValidationInput
): BridgeValidationResult {
  const violations: string[] = [];
  const router = selectBridgeRouter(input);
  const linkEnv = process.env[config.linkTokenEnv]?.trim() as Address | undefined;

  let receiverEncoding: Hex | undefined;
  if (router === "ccip") {
    if (!input.recipient) {
      violations.push("CCIP_RECEIVER: recipient required for programmable messages");
    } else {
      receiverEncoding = encodeCcipReceiver(input.recipient);
    }
    if (!linkEnv?.match(/^0x[a-fA-F0-9]{40}$/)) {
      violations.push(
        `CCIP_FEE_TOKEN: ${config.linkTokenEnv} must be set to verified LINK address`
      );
    }
  }

  if (router === "cctp" && !input.token) {
    violations.push("CCTP_TOKEN: USDC bridge requires token address");
  }

  if (router === "native" && input.slaFastLiquidity) {
    violations.push(
      "BRIDGE_MATRIX: native canonical bridge incompatible with fast liquidity SLA — use across"
    );
  }

  if (config.enforceBridgeMatrix && input.intent === "bridge" && router === "native") {
    violations.push(
      "BRIDGE_MATRIX: use ccip for programmable messages, cctp for USDC, native for trustless deposits"
    );
  }

  return {
    router,
    receiverEncoding,
    feeToken: linkEnv,
    violations,
  };
}
