export class L2NetworkGateError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly gateId: string
  ) {
    super(message);
    this.name = "L2NetworkGateError";
  }
}
