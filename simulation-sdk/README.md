# @defi-agent/simulation-sdk

Production **Layer 2 (Simulation Layer)** — fork state, trace simulation, gas oracle, MEV scan, validated execution plan for L3 signing.

## Quick start

```bash
cd simulation-sdk
npm install
npm test
npm run build
npm run start:proxy   # :8788
```

## L1 handoff

```typescript
import { Layer2Pipeline } from "@defi-agent/simulation-sdk";

const l2 = new Layer2Pipeline();
const result = await l2.simulate({
  agentBundle: l1Result.agentBundle!,
  forceMode: "deterministic", // or omit when ARBITRUM_RPC_URL is set
});

if (result.readyForSigning) {
  // result.validatedPlan → Layer 3 cryptography
}
```

## Full stack E2E (Option B)

```bash
# From layer 2 repo root
export GROQ_API_KEY=...
npx tsx scripts/l1-l2-e2e.ts
```

## MCP (Option C)

See `../mcp-server/README.md`.
