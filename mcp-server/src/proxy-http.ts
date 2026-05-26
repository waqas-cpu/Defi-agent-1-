export function resolveBaseUrl(
  urlEnv: string | undefined,
  portEnv: string | undefined,
  defaultPort: string
): string {
  const explicit = urlEnv?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const port = portEnv?.trim() || defaultPort;
  return `http://127.0.0.1:${port}`;
}

export async function readJsonResponse(res: Response, label: string): Promise<unknown> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${label} returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
}

export class LayerProxyClient {
  constructor(
    private readonly label: string,
    private readonly baseUrl: string,
    private readonly paths: { health: string; action: string }
  ) {}

  get endpoint(): string {
    return this.baseUrl;
  }

  async health(timeoutMs = 10_000): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}${this.paths.health}`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await readJsonResponse(res, this.label);
    if (!res.ok) {
      throw new Error(`${this.label} health failed (${res.status}): ${JSON.stringify(body)}`);
    }
    return body;
  }

  async postAction(body: unknown, timeoutMs = 180_000): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}${this.paths.action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? `${v.toString()}n` : v)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const parsed = await readJsonResponse(res, this.label);
    if (!res.ok) {
      throw new Error(`${this.label} request failed (${res.status}): ${JSON.stringify(parsed)}`);
    }
    return parsed;
  }
}
