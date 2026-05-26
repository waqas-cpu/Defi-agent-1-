/**
 * Verifies Sepolia RPCs, Groq, Flashbots signer, and optional alerts.
 * Run: npx tsx scripts/verify-env.ts
 */
import { createPublicClient, http } from "viem";
import { arbitrumSepolia, sepolia, zksyncSepoliaTestnet } from "viem/chains";
import { loadRootEnv } from "./load-env.js";

loadRootEnv();

type Check = { name: string; ok: boolean; detail: string };

const checks: Check[] = [];

async function rpcCheck(name: string, url: string | undefined, chain: typeof sepolia): Promise<void> {
  if (!url) {
    checks.push({ name, ok: false, detail: "env var missing" });
    return;
  }
  try {
    const t0 = Date.now();
    const client = createPublicClient({ chain, transport: http(url, { timeout: 12_000 }) });
    const block = await client.getBlockNumber();
    checks.push({
      name,
      ok: true,
      detail: `block ${block} (${Date.now() - t0}ms)`,
    });
  } catch (e) {
    checks.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e) });
  }
}

async function main(): Promise<void> {
  await rpcCheck("ETH_RPC (Sepolia)", process.env.ETH_RPC_URL, sepolia);
  await rpcCheck("ARBITRUM_RPC (Sepolia)", process.env.ARBITRUM_RPC_URL, arbitrumSepolia);
  await rpcCheck("ZKSYNC_RPC (Sepolia)", process.env.ZKSYNC_RPC_URL, zksyncSepoliaTestnet);

  if (process.env.FLASHBOTS_SIGNER_ADDRESS && process.env.FLASHBOTS_SIGNER_PRIVATE_KEY) {
    checks.push({
      name: "FLASHBOTS_SIGNER",
      ok: true,
      detail: `address ${process.env.FLASHBOTS_SIGNER_ADDRESS.slice(0, 10)}… (cast-generated)`,
    });
  } else {
    checks.push({ name: "FLASHBOTS_SIGNER", ok: false, detail: "missing signer env" });
  }

  if (process.env.FLASHBOTS_RPC_URL) {
    checks.push({ name: "FLASHBOTS_RPC", ok: true, detail: "configured" });
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${groqKey}` },
      });
      checks.push({
        name: "GROQ_API",
        ok: res.ok,
        detail: res.ok ? "models OK" : `HTTP ${res.status}`,
      });
    } catch (e) {
      checks.push({
        name: "GROQ_API",
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  } else {
    checks.push({ name: "GROQ_API", ok: false, detail: "GROQ_API_KEY missing" });
  }

  if (process.env.DISCORD_WEBHOOK_URL) {
    checks.push({ name: "DISCORD_WEBHOOK", ok: true, detail: "configured" });
  }
  const telegramToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const telegramChat = process.env.TELEGRAM_CHAT_ID?.trim();
  if (telegramToken && telegramChat) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${telegramToken}/getMe`);
      const data = (await res.json()) as { ok?: boolean };
      checks.push({
        name: "TELEGRAM_BOT",
        ok: Boolean(data.ok),
        detail: data.ok ? "getMe OK" : "invalid token",
      });
    } catch (e) {
      checks.push({
        name: "TELEGRAM_BOT",
        ok: false,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  } else if (telegramToken) {
    checks.push({
      name: "TELEGRAM_BOT",
      ok: true,
      detail: "skipped (set TELEGRAM_CHAT_ID to validate send)",
    });
  }

  const pqcPath = process.env.PQC_KEYSTORE_PATH;
  if (pqcPath) {
    checks.push({ name: "PQC_KEYSTORE_PATH", ok: true, detail: pqcPath });
  } else {
    checks.push({ name: "PQC_KEYSTORE_PATH", ok: false, detail: "not set" });
  }

  const pqcPw = process.env.PQC_KEYSTORE_PASSWORD?.trim();
  if (process.env.PQC_ENV === "production") {
    checks.push({
      name: "PQC_KEYSTORE_PASSWORD",
      ok: Boolean(pqcPw && pqcPw.length >= 16),
      detail: pqcPw ? "set" : "required for PQC_ENV=production",
    });
  } else if (pqcPw) {
    checks.push({ name: "PQC_KEYSTORE_PASSWORD", ok: true, detail: "set" });
  }

  const threshold = parseInt(process.env.PQC_SAFE_THRESHOLD ?? "2", 10);
  const guardians = (process.env.PQC_SAFE_GUARDIANS ?? "").split(",").filter(Boolean);
  const pqcProduction = process.env.PQC_ENV === "production";
  checks.push({
    name: "PQC_SAFE_GUARDIANS",
    ok: pqcProduction
      ? guardians.length >= threshold
      : guardians.length >= threshold || guardians.length === 0,
    detail: pqcProduction
      ? `${guardians.length}/${threshold} required for production`
      : `${guardians.length} configured (optional in development)`,
  });

  if (process.env.PQC_ZK_PROVER_URL) {
    checks.push({ name: "PQC_ZK_PROVER", ok: true, detail: "URL configured" });
  }

  console.log("\n=== Layer 1 + Layer 2 + Layer 3 environment checks ===\n");
  for (const c of checks) {
    console.log(`${c.ok ? "✓" : "✗"} ${c.name}: ${c.detail}`);
  }

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} passed\n`);
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
