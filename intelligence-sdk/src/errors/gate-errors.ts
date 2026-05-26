export type GateErrorCode =
  | "G1-001"
  | "G1-002"
  | "G1-003"
  | "G1-004"
  | "G2-001"
  | "G3-STEP-EXCEEDED"
  | "G3-LOW-CONFIDENCE"
  | "G3-TIMEOUT"
  | "G4-STALE"
  | "G5-BLOCK"
  | "G6-001";

export class Layer1GateError extends Error {
  readonly gate: string;
  readonly code: GateErrorCode;

  constructor(gate: string, code: GateErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "Layer1GateError";
    this.gate = gate;
    this.code = code;
  }
}
