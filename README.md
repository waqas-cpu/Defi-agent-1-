# DeFi Agent — Layer 2 Stack

Backend for an agentic DeFi IDE: intelligence (L1), simulation (L2), PQC cryptography (L3), execution (L4), and an HTTP API gateway for the frontend.

## Packages

| Package | Port | Role |
|---------|------|------|
| `intelligence-sdk/` | 8787 | L1 — Groq reasoning, gates, market |
| `simulation-sdk/` | 8788 | L2 — fork simulate, gas, MEV |
| `pqc-sdk/` | 8789 | L3 — PQC signing, compliance |
| `execution-sdk/` | 8790 | L4 — tx build, MEV/Safe, broadcast |
| `l2-network-sdk/` | 8786 | L2 network — zkSync / Arbitrum routing |
| `api-gateway/` | 8800 | **Frontend API** — orchestrates L1–L4 |
| `mcp-server/` | — | MCP tools → HTTP proxies |

## Quick start

```bash
cp .env.example .env
# Fill GROQ_API_KEY and RPC URLs in .env

npm run build:all

# Four terminals — backend proxies
npm run start:l1
npm run start:l2
npm run start:l3
npm run start:l4

# API gateway (frontend entry)
npm run start:api

# Verify
npm run verify:api-gateway
```

## Frontend

Point your UI at the gateway only (no Viem required for the agent pipeline):

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8800
```

`POST /v1/agent/run` — see [api-gateway/README.md](api-gateway/README.md).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build:all` | Build all packages |
| `npm run test:all` | Unit tests |
| `npm run verify:all` | Layer pipeline checks |
| `npm run test:e2e:stack` | L1→L4 E2E |
| `npm run verify:api-gateway` | Gateway + full stack |

## Branches

| Branch | Purpose |
|--------|---------|
| `main` | Default — full backend stack |
| `feature/layer2-api-gateway-stack` | Same stack (feature branch) |

## Security

- Do not commit `.env` or `pqc-sdk/.keystore/`.
- Use `.env.example` as the template.
- Production: set `EXECUTION_LIVE`, `PQC_ENV=production`, real keystores and guardians.
