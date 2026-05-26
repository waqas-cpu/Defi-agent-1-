# @defi-agent/execution-sdk

Layer 4 Execution SDK — transaction builder, nonce manager, MEV relay, Safe guardian, and broadcast.

Implements the execution layer rules from the horizontal/vertical decomposition and integration gates specs.

## Modules (horizontal)

| Module | Spec role | Implementation |
|--------|-----------|----------------|
| Transaction Builder | Rule 1, 3 | `tx-builder.ts` |
| Security / Guardian | Rule 2, 5 | L3 handoff + `safe-relay.ts` |
| Nonce Manager | Rule 4 | `nonce-manager.ts` |
| MEV + Transport | Rule 6 | `mev-relay.ts`, `network-gateway.ts` |

## Gates

| Gate | Purpose |
|------|---------|
| EXEC-GATE-00 | L3 handoff + env (signer, RPC) |
| EXEC-GATE-01 | Tx builder + preflight simulation |
| EXEC-GATE-02 | Nonce queue (max 3 in-flight, stuck detection) |
| EXEC-GATE-03 | MEV routing (Flashbots / sequencer / public) |
| EXEC-GATE-04 | Safe multi-sig for >$50k |
| EXEC-GATE-05 | Broadcast (dry-run or live) |
| EXEC-GATE-06 | `executionBundle` (`l4-v1`) |

## Usage

```bash
npm install
npm run test:unit
npm run start:proxy   # POST http://127.0.0.1:8790/v1/layer4/execute
```

```typescript
import { Layer4Pipeline } from "@defi-agent/execution-sdk";

const l4 = new Layer4Pipeline();
const result = await l4.execute({
  signedBundle: l3Response.signedBundle,
  dryRun: true,
  txValueUsd: 100,
  mevSandwichRisk: "low",
});
```

## Mock wallet (development)

Public Hardhat/Anvil account #0 — **no real funds**:

| Field | Value |
|-------|--------|
| Address | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| Private key | `0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80` |

```bash
# From repo root
npm run check:execution-mock
```

```typescript
import {
  applyMockExecutionWalletToEnv,
  MOCK_EXECUTION_WALLET_ADDRESS,
} from "@defi-agent/execution-sdk";

applyMockExecutionWalletToEnv();
```

Set `EXECUTION_USE_MOCK_WALLET=0` to disable auto-fallback in development.

## Production

```bash
EXECUTION_ENV=production
EXECUTION_PRIVATE_KEY=0x...   # your own key — never the mock key
EXECUTION_LIVE=true          # required for on-chain broadcast
ARBITRUM_RPC_URL=https://...
PQC_SAFE_GUARDIANS=0x...,0x...
```

**Default is dry-run** — no funds spent until `EXECUTION_LIVE=true`.

## Full stack

```bash
npm run verify:execution
npm run test:e2e:stack   # L1→L2→L3→L4 (needs GROQ_API_KEY)
```
