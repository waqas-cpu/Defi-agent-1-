export type GateErrorCode =
  | "G1-RPC"
  | "G1-NETWORK"
  | "G2-REVERT"
  | "G2-ENCODE"
  | "G3-GAS"
  | "G4-MEV"
  | "G5-VALIDATE"
  | "G6-001"
  | "UNKNOWN";

export class Layer2GateError extends Error {
  readonly gate: string;
  readonly code: GateErrorCode;

  constructor(gate: string, code: GateErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "Layer2GateError";
    this.gate = gate;
    this.code = code;
  }
}
