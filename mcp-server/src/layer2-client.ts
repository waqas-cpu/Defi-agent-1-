import { LayerProxyClient, resolveBaseUrl } from "./proxy-http.js";

export function resolveLayer2BaseUrl(): string {
  return resolveBaseUrl(process.env.LAYER2_URL, process.env.LAYER2_PORT, "8788");
}

export class Layer2HttpClient extends LayerProxyClient {
  constructor(baseUrl = resolveLayer2BaseUrl()) {
    super("Layer 2", baseUrl, { health: "/health", action: "/v1/layer2/simulate" });
  }

  simulate(req: Record<string, unknown>): Promise<unknown> {
    return this.postAction(req);
  }
}
