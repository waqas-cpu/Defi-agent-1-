import { defaultLayer4Config, type Layer4GateConfig } from "./layer4-config.js";

export function isProductionEnv(): boolean {
  return (
    process.env.EXECUTION_ENV === "production" ||
    process.env.NODE_ENV === "production"
  );
}

export function resolveLayer4Config(
  partial?: Partial<Layer4GateConfig>
): Layer4GateConfig {
  const prod = isProductionEnv();
  return {
    ...defaultLayer4Config,
    ...partial,
    gate0: {
      strictEnv: prod,
      ...partial?.gate0,
    },
    gate5: {
      liveBroadcast:
        partial?.gate5?.liveBroadcast ??
        (prod ? process.env.EXECUTION_LIVE === "true" : false),
      ...partial?.gate5,
    },
  };
}

export function defaultDryRun(config: Layer4GateConfig): boolean {
  return !config.gate5.liveBroadcast;
}
