# @defi-agent/pqc-sdk

Layer 3 Post-Quantum Cryptography SDK — NIST ML-DSA-65, ML-KEM-768, SLH-DSA-SHAKE-256s, ZK compliance.

## Production deployment

Set in `.env`:

```bash
PQC_ENV=production
PQC_KEYSTORE_PATH=/secure/pqc/keys.enc.json
PQC_KEYSTORE_PASSWORD=<strong-secret-min-16-chars>
PQC_DILITHIUM_LEVEL=3
PQC_KYBER_LEVEL=768
PQC_SAFE_THRESHOLD=2
PQC_SAFE_GUARDIANS=0x...,0x...,0x...
PQC_AUDIT_LOG_PATH=/var/log/agent/pqc-audit.jsonl
# Optional live ZK (otherwise set PQC_ALLOW_MOCK_ZK=1 only in dev)
PQC_ZK_PROVER_URL=https://your-noir-prover/v1
```

**Do not** set `PQC_FAST_MODE=1` in production.

### Production behavior

| Control | Behavior |
|---------|----------|
| `PQC_ENV=production` | Strict G0 env, strong keystore password required |
| `complianceInputs` | **Required** on every sign request |
| `deployBytecode` | SPHINCS+ (G3) runs **only** when provided (deploy txs) |
| `txValueUsd` > $50k | Requires `guardianSignatures` ≥ `PQC_SAFE_THRESHOLD` |
| Post-sign | ML-DSA-65 verify round-trip before bundle emit |
| Audit | Append-only log at `PQC_AUDIT_LOG_PATH` (no secret material) |

## Pipeline

```
L2 validatedPlan (l2-v1) → Layer3Pipeline.sign() → signedExecutionBundle (l3-v1)
```

Gates: **PQC-GATE-00** … **PQC-GATE-06**

## Commands

```bash
npm install
npm run test:unit
npm run build
npm run start:proxy    # http://127.0.0.1:8789/v1/layer3/sign
```

From repo root:

```bash
npm run verify:pqc
npm run test:e2e:full   # L1→L2→L3 (needs GROQ_API_KEY)
```

## MCP tools

- `layer3_health`
- `layer3_sign` (pass `layer2Response` from `layer2_simulate`)
