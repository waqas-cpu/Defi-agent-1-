import { LayerProxyClient, resolveBaseUrl } from "./proxy-http.js";

export function resolveLayer4BaseUrl(): string {
  return resolveBaseUrl(process.env.LAYER4_URL, process.env.LAYER4_PORT, "8790");
}

export class Layer4HttpClient extends LayerProxyClient {
  constructor(baseUrl = resolveLayer4BaseUrl()) {
    super("Layer 4", baseUrl, { health: "/health", action: "/v1/layer4/execute" });
  }

  execute(req: Record<string, unknown>): Promise<unknown> {
    return this.postAction(req);
  }
}
