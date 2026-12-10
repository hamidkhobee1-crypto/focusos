/**
 * CLI wrapper over src/lib/db-safety.ts (pure, unit-tested decisions).
 * Run with bun: `bun scripts/db-safety.ts <guard-push|guard-migrate|guard-reset>`
 * package.json pipes this gate in front of every dev/destructive db script.
 */

import { decideMigrate, decidePush, decideReset, type SafetyEnv } from "../src/lib/db-safety";

const GATES: Record<string, (env: SafetyEnv) => ReturnType<typeof decidePush>> = {
  "guard-push": decidePush,
  "guard-migrate": decideMigrate,
  "guard-reset": decideReset,
};

const command = process.argv[2];
const gate = GATES[command];
if (!gate) {
  console.error(`usage: bun scripts/db-safety.ts <${Object.keys(GATES).join("|")}>`);
  process.exit(2);
}
const decision = gate(process.env as SafetyEnv);
if (!decision.allowed) {
  console.error(`[db-safety] BLOCKED ${command}`);
  console.error(`[db-safety] ${decision.reason}`);
  if (decision.hint) console.error(`[db-safety] ${decision.hint}`);
  process.exit(1);
}
console.log(`[db-safety] OK ${command} → target: ${decision.target}`);
