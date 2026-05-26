/**
 * Run all layer verify scripts with shared .env — precise stack health check.
 * Run: npm run verify:all
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const steps: { name: string; script: string }[] = [
  { name: "L2 Network", script: "verify:l2-network" },
  { name: "Simulation", script: "verify:simulation" },
  { name: "PQC", script: "verify:pqc" },
  { name: "Execution", script: "verify:execution" },
];

function runStep(name: string, npmScript: string): boolean {
  console.log(`\n>>> ${name} (${npmScript})`);
  const r = spawnSync("npm", ["run", npmScript], {
    cwd: root,
    shell: true,
    stdio: "inherit",
    env: process.env,
  });
  return r.status === 0;
}

async function main(): Promise<void> {
  console.log("=== DeFi Agent stack verify (using .env) ===\n");
  const results: { name: string; ok: boolean }[] = [];

  for (const step of steps) {
    results.push({ name: step.name, ok: runStep(step.name, step.script) });
  }

  console.log("\n=== Summary ===");
  for (const r of results) {
    console.log(`  ${r.ok ? "OK" : "FAIL"}  ${r.name}`);
  }
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} layers passed\n`);

  console.log(">>> Environment (verify:env)");
  const envOk = runStep("Environment", "verify:env");

  const layersOk = ok === results.length;
  console.log("\n=== Final ===");
  console.log(`  ${layersOk ? "OK" : "FAIL"}  Pipeline layers (${ok}/${results.length})`);
  console.log(`  ${envOk ? "OK" : "FAIL"}  Environment\n`);

  process.exit(layersOk && envOk ? 0 : 1);
}

main();
