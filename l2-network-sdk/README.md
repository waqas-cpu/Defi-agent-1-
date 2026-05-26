# @defi-agent/l2-network-sdk

**Layer 05 — L2 Network Layer** (zkSync Era, Arbitrum One, sequencer, CCIP bridge).

Implements rules from:

- `l2_network_layer_gates.md`
- `L2_Network_Layer_Decomposition (2).md` (horizontal)
- `l2_network_layer_decomposition (1).md` (vertical)

> Distinct from `@defi-agent/simulation-sdk` (agent simulation layer L1→validated plan).

## Gates

| Gate | Component | Rules |
|------|-----------|--------|
| L2-NET-GATE-00 | Env | Zod validation for RPC / paymaster / LINK |
| L2-NET-GATE-01 | `l2-zks` | Native AA paymaster, gas &lt; $0.001, &lt;1s soft finality |
| L2-NET-GATE-02 | `l2-arb` | `fallback()` seq→RPC, 7-day withdrawal SLA, arb-native protocols |
| L2-NET-GATE-03 | `l2-seq` | `checkSequencer()`, &lt;100ms, public RPC fallback |
| L2-NET-GATE-04 | `l2-bridge` | CCIP encoding, LINK fee token, bridge matrix |
| L2-NET-GATE-05 | Orchestrate | `l2-net-v1` network plan bundle |

## Usage

```bash
cd l2-network-sdk
npm install
npm run test:unit
npm run start:proxy   # http://127.0.0.1:8786
```

```typescript
import { L2NetworkPipeline } from "@defi-agent/l2-network-sdk";

const l2net = new L2NetworkPipeline();
const result = await l2net.plan({
  targetChain: "auto",
  intent: "swap",
  protocol: "uniswap-v3",
  dryRun: true,
});
```

## Environment

```bash
ZKSYNC_RPC_URL=
ARB_SEQ_URL=
ARB_RPC_URL=
ARBITRUM_RPC_URL=
PAYMASTER_ADDR=
LINK_TOKEN_ADDRESS=
ETH_USD_PRICE=3000
L2_NETWORK_PORT=8786
L2_NETWORK_LIVE=false
```

## Production

```bash
L2_NETWORK_ENV=production
L2_NETWORK_LIVE=true          # required for live gate enforcement (no relaxed dry-run)
ZKSYNC_RPC_URL=https://...
ARB_SEQ_URL=https://...
ARB_RPC_URL=https://...
PAYMASTER_ADDR=0x...
LINK_TOKEN_ADDRESS=0x...      # CCIP fee token
ETH_USD_PRICE=3000
L2_NETWORK_AUDIT=1            # structured JSON audit logs
```

**Safety defaults**

- Production without `L2_NETWORK_LIVE=true` → always **dry-run** (gates relaxed for simulation).
- Production with `L2_NETWORK_LIVE=true` → **full gate enforcement**; missing env fails fast.
- `/health` returns **503** in production when env gate fails.
- Request body capped at 256KB; invalid JSON returns `INVALID_JSON` (no stack traces).

**Networks:** `chain-registry.json` includes Sepolia (300, 421614) and mainnet (324, 42161). Production resolves to mainnet keys when `L2_NETWORK_ENV=production`.

## Verify

```bash
npm run verify:l2-network
```
