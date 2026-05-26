import { LayerProxyClient, resolveBaseUrl } from "./proxy-http.js";

export const layer1 = new LayerProxyClient(
  "Layer 1",
  resolveBaseUrl(process.env.LAYER1_URL, process.env.LAYER1_PORT, "8787"),
  { health: "/health", action: "/v1/layer1/process" }
);

export const layer2 = new LayerProxyClient(
  "Layer 2",
  resolveBaseUrl(process.env.LAYER2_URL, process.env.LAYER2_PORT, "8788"),
  { health: "/health", action: "/v1/layer2/simulate" }
);

export const layer3 = new LayerProxyClient(
  "Layer 3",
  resolveBaseUrl(process.env.LAYER3_URL, process.env.LAYER3_PORT, "8789"),
  { health: "/health", action: "/v1/layer3/sign" }
);

export const layer4 = new LayerProxyClient(
  "Layer 4",
  resolveBaseUrl(process.env.LAYER4_URL, process.env.LAYER4_PORT, "8790"),
  { health: "/health", action: "/v1/layer4/execute" }
);

export const l2Network = new LayerProxyClient(
  "L2 Network",
  resolveBaseUrl(process.env.L2_NETWORK_URL, process.env.L2_NETWORK_PORT, "8786"),
  { health: "/health", action: "/v1/l2-network/plan" }
);

export function backendEndpoints() {
  return {
    layer1: layer1.endpoint,
    layer2: layer2.endpoint,
    layer3: layer3.endpoint,
    layer4: layer4.endpoint,
    l2Network: l2Network.endpoint,
  };
}
