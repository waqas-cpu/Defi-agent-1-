import { LayerProxyClient, resolveBaseUrl } from "./proxy-http.js";

export function resolveLayer1BaseUrl(): string {
  return resolveBaseUrl(process.env.LAYER1_URL, process.env.LAYER1_PORT, "8787");
}

export interface Layer1ProcessRequest {
  userStrategy: string;
  confidenceThreshold?: number;
  chainId?: number;
  actorId?: string;
  context?: Record<string, unknown>;
}

export class Layer1HttpClient extends LayerProxyClient {
  constructor(baseUrl = resolveLayer1BaseUrl()) {
    super("Layer 1", baseUrl, { health: "/health", action: "/v1/layer1/process" });
  }

  process(req: Layer1ProcessRequest): Promise<unknown> {
    return this.postAction(req, 120_000);
  }
}
