export class Layer4GateError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly gateId: string
  ) {
    super(message);
    this.name = "Layer4GateError";
  }
}
