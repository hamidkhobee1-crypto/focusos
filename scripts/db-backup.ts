/**
 * CLI wrapper over src/lib/db-backup.ts (pure, integration-tested core).
 *
 *   bun scripts/db-backup.ts [--out <dir>] [--verify]
 *
 * Writes <dir>/<timestamp>-<host>.sql (+ .manifest.json). --verify replays
 * the dump into a disposable local file database and compares row counts —
 * the deploy workflow runs it with --verify BEFORE applying migrations, so a
 * broken backup fails the pipeline instead of shipping a worthless one.
 */

import { createClient } from "@libsql/client";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  backupTargetLabel,
  compareCounts,
  countsOf,
  dumpDatabase,
  restoreDatabase,
  type BackupClient,
} from "../src/lib/db-backup";

const argv = process.argv.slice(2);
let outDir = "db/backups";
let verify = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--out") outDir = argv[++i] ?? outDir;
  if (argv[i] === "--verify") verify = true;
}

const url = (process.env.DATABASE_URL ?? "").trim();
if (!url) {
  console.error("[db-backup] DATABASE_URL is not set — nothing to back up.");
  process.exit(1);
}
const authToken = process.env.DATABASE_AUTH_TOKEN;
const client = createClient({
  url,
  ...(url.startsWith("libsql://") ? { authToken: authToken ?? "" } : {}),
}) as unknown as BackupClient;

console.log("[db-backup] reading source database…");
const dump = await dumpDatabase(client);
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const base = `${stamp}-${backupTargetLabel(url)}`;
const sqlPath = join(outDir, `${base}.sql`);
writeFileSync(sqlPath, dump.sql, "utf8");
const sqlBytes = readFileSync(sqlPath).length;

let verification: {
  ok: boolean;
  mismatches: Array<{ table: string; source: number; restored: number }>;
  mode: string;
} = { ok: false, mismatches: [], mode: "skipped" };

if (verify) {
  const tempDb = join(
    tmpdir(),
    `focusos-restore-check-${Date.now()}-${Math.random().toString(36).slice(2)}.db`
  );
  try {
    const probe = createClient({ url: `file:${tempDb}` }) as unknown as BackupClient;
    await restoreDatabase(probe, dump.sql);
    const restored = await countsOf(probe);
    verification = { ...compareCounts(dump.tableCounts, restored), mode: "disposable-restore" };
  } finally {
    rmSync(tempDb, { force: true });
    rmSync(`${tempDb}-journal`, { force: true });
  }
  console.log(
    verification.ok
      ? `[db-backup] restore verification OK — all ${Object.keys(dump.tableCounts).length} table counts match.`
      : `[db-backup] restore verification FAILED: ${JSON.stringify(verification.mismatches)}`
  );
}

const manifest = {
  generatedAt: new Date().toISOString(),
  target: backupTargetLabel(url),
  sqlFile: `${base}.sql`,
  sqlBytes,
  sha256: dump.checksum,
  tableCounts: dump.tableCounts,
  restoreVerification: verification,
};
writeFileSync(join(outDir, `${base}.manifest.json`), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`[db-backup] dump written: ${sqlPath} (${sqlBytes} bytes, sha256 ${dump.checksum.slice(0, 16)}…)`);
console.log(`[db-backup] tables: ${JSON.stringify(dump.tableCounts)}`);
if (verify && !verification.ok) process.exit(1);
