# @defi-agent/api-gateway

**Frontend ↔ backend bridge.** Single HTTP API for your UI; orchestrates existing L1–L4 proxies.

```
┌─────────────┐     :8800      ┌──────────────┐     HTTP      ┌─────────────────┐
│  Frontend   │ ─────────────► │  API Gateway │ ────────────► │ L1 :8787        │
│  (next)     │                │  (this pkg)  │               │ L2 :8788       │
└─────────────┘                └──────────────┘               │ L3 :8789       │
                                                              │ L4 :8790       │
                                                              │ L2-net :8786   │
                                                              └─────────────────┘
```

## Prerequisites

Start backend proxies (four terminals):

```bash
npm run start:l1
npm run start:l2
npm run start:l3
npm run start:l4
```

Optional: `npm run start:l2net` for rollup routing.

## Start gateway

```bash
npm run start:api
# → http://127.0.0.1:8800
```

## Primary endpoint (use this from the frontend)

`POST /v1/agent/run`

```json
{
  "userStrategy": "Swap 0.01 ETH for USDC on Uniswap v3 with max 0.5% slippage",
  "confidenceThreshold": 0.75,
  "network": "arbitrum_sepolia",
  "chainId": 421614,
  "txValueUsd": 100,
  "dryRun": true,
  "forceDeterministic": true
}
```

Response (`200` completed, `207` partial, `422` failed):

```json
{
  "requestId": "…",
  "status": "completed",
  "durationMs": 45000,
  "stages": { "l1": { "ok": true }, "l2": { "ok": true }, "l3": { "ok": true }, "l4": { "ok": true } },
  "artifacts": { "layer1": {}, "layer2": {}, "layer3": {}, "layer4": {} },
  "errors": []
}
```

## Other routes

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Gateway + all backends |
| GET | `/v1` | Route catalog |
| POST | `/v1/agent/l1/process` | L1 only passthrough |
| POST | `/v1/agent/l2/simulate` | L2 only |
| POST | `/v1/agent/l3/sign` | L3 only |
| POST | `/v1/agent/l4/execute` | L4 only |
| POST | `/v1/l2-network/plan` | L2 network layer |

## Frontend env (example)

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8800
```

```typescript
const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/v1/agent/run`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ userStrategy, dryRun: true, forceDeterministic: true }),
});
const data = await res.json();
```

## Verify

```bash
npm run verify:api-gateway
```

## Env

| Variable | Default |
|----------|---------|
| `API_GATEWAY_PORT` | `8800` |
| `API_CORS_ORIGIN` | `*` |
| `LAYER1_URL` … `LAYER4_URL` | See root `.env` |
