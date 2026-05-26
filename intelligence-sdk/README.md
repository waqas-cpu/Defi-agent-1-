# @defi-agent/intelligence-sdk

Production **Layer 1 (Intelligence Layer)** for the Autonomous DeFi Agent / Agentic IDE stack.

Implements the four horizontal subsystems and six integration gates from the Layer 1 specification:

| Subsystem | ID | Gate(s) |
|-----------|-----|---------|
| NL Strategy Parser | `nlp` | G1, G2 |
| Groq LLM Reasoner | `groq` | G3 |
| Market Intelligence | `mkt` | G4 |
| Risk Assessment Engine | `risk` | G5 |
| Orchestration | — | G6 |

## Quick start

```bash
cd intelligence-sdk
npm install
cp .env.example .env   # set GROQ_API_KEY
npm run build
npm test
```

### Programmatic use

```typescript
import { Layer1Pipeline } from "@defi-agent/intelligence-sdk";

const pipeline = new Layer1Pipeline({
  groqApiKey: process.env.GROQ_API_KEY!,
});

const result = await pipeline.process({
  userStrategy: "Swap 10 ETH for USDC if price > $2500",
  confidenceThreshold: 0.85,
  context: {
    userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 },
  },
});

if (result.readyForSimulation) {
  // Hand off result.agentBundle to Layer 2 simulation
}
```

### Tier 1 local proxy (IDE background worker)

```bash
npm run start:proxy
# POST http://127.0.0.1:8787/v1/layer1/process
# GET  http://127.0.0.1:8787/health
```

## Architecture

```
User strategy → G1 (Groq LLaMA parse + Zod) → G2 (acyclic graph, protocol registry)
             → G4 (Pyth / Chainlink / TWAP median + attestation) → G3 (Mixtral ReAct + tools)
             → G5 (slippage, TVL, audits, health factor) → G6 (AgentBundle)
```

- **G1**: `llama-3.3-70b-versatile`, JSON mode, prompt-injection guard  
- **G3**: `mixtral-8x7b-32768`, max 5 ReAct steps, tools `check_liquidity`, `fetch_price`  
- **G4**: Pyth Hermes HTTP + aggregated feeds; staleness warnings reduce confidence  
- **G5**: Hard gate — slippage &lt; 0.5%, TVL &gt; $10M, audits ≥ 2, HF &gt; 1.5  

## Configuration

Copy `agentic-ide.config.json` into your IDE workspace or pass `config` to `Layer1Pipeline`.

## Layer 2 handoff

When `readyForSimulation === true`, use `agentBundle` (`version: "l1-v1"`) with chained proofs `g1`–`g5` and optional `reasoningTrace`.

## License

MIT
