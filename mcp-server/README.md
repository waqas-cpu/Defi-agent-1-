# @defi-agent/agentic-ide-mcp

MCP stdio server — **all layers use local HTTP proxies** (no in-process SDK pipelines).

| Layer | Port | Start | MCP tools |
|-------|------|-------|-----------|
| L1 Intelligence | 8787 | `npm run start:l1` | `layer1_health`, `layer1_process` |
| L2 Simulation | 8788 | `npm run start:l2` | `layer2_health`, `layer2_simulate` |
| L3 PQC | 8789 | `npm run start:l3` | `layer3_health`, `layer3_sign` |
| L4 Execution | 8790 | `npm run start:l4` | `layer4_health`, `layer4_execute` |

Secrets and RPC config live in repo-root `.env` (loaded by each proxy via `--env-file=../.env`).

## Setup

```bash
npm run build:all

# Four terminals (or background jobs)
npm run start:l1
npm run start:l2
npm run start:l3
npm run start:l4

npm run build --prefix mcp-server
npm run verify:mcp-proxies
```

## Cursor MCP config

Copy from `cursor-mcp.example.json`:

```json
{
  "mcpServers": {
    "agentic-defi": {
      "command": "node",
      "args": ["E:/Defi agent 1/layer 2/mcp-server/dist/index.js"],
      "env": {
        "LAYER1_URL": "http://127.0.0.1:8787",
        "LAYER2_URL": "http://127.0.0.1:8788",
        "LAYER3_URL": "http://127.0.0.1:8789",
        "LAYER4_URL": "http://127.0.0.1:8790",
        "DEFAULT_CHAIN_ID": "421614"
      }
    }
  }
}
```

`GROQ_API_KEY` is only required on the **L1 proxy** process, not in MCP env.

## Env overrides

| Variable | Default |
|----------|---------|
| `LAYER1_URL` / `LAYER1_PORT` | `http://127.0.0.1:8787` |
| `LAYER2_URL` / `LAYER2_PORT` | `http://127.0.0.1:8788` |
| `LAYER3_URL` / `LAYER3_PORT` | `http://127.0.0.1:8789` |
| `LAYER4_URL` / `LAYER4_PORT` | `http://127.0.0.1:8790` |
