import { LayerProxyClient, resolveBaseUrl } from "./proxy-http.js";

export function resolveLayer3BaseUrl(): string {
  return resolveBaseUrl(process.env.LAYER3_URL, process.env.LAYER3_PORT, "8789");
}

export class Layer3HttpClient extends LayerProxyClient {
  constructor(baseUrl = resolveLayer3BaseUrl()) {
    super("Layer 3", baseUrl, { health: "/health", action: "/v1/layer3/sign" });
  }

  sign(req: Record<string, unknown>): Promise<unknown> {
    return this.postAction(req, 300_000);
  }
}
