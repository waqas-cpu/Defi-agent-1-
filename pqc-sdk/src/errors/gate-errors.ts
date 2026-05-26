export class Layer3GateError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly gateId: string
  ) {
    super(message);
    this.name = "Layer3GateError";
  }
}
