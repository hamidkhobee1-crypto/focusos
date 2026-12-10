/**
 * Database backup core — §3 of the 2026-12-11 independent audit.
 *
 * "Back up before production migrations" was missing: deploy.yml applied
 * prisma/migrations straight onto Turso. The deploy workflow now runs
 * scripts/db-backup.ts (thin CLI over THIS pure module) before
 * turso-migrate.mjs and keeps the dump as a private, access-controlled build
 * artifact (never committed to git).
 *
 * The dump (single transaction, foreign_keys off):
 *   schema of every table + every row + indexes + triggers + the
 *   _prisma_migrations table itself, so a restored database keeps an honest
 *   migration state and the next deploy applies only what is missing.
 *
 * Verification (--verify, mandatory in the deploy workflow): the dump is
 * replayed into a DISPOSABLE local file database (os.tmpdir, deleted after)
 * and per-table row counts are compared against the source. A backup that
 * cannot be restored is worthless — it must fail the pipeline instead.
 *
 * Works against both production (DATABASE_URL=libsql://… +
 * DATABASE_AUTH_TOKEN) and local file DBs (DATABASE_URL=file:…).
 * Pure functions are deterministic and integration-tested; no process state,
 * no temp files, no console I/O here — the CLI wrapper owns those.
 */

import { createHash } from "node:crypto";

/** Minimal client surface actually used — satisfied by @libsql/client. */
export interface BackupClient {
  execute(
    sql: string | { sql: string; args?: unknown[] }
  ): Promise<{ rows: Record<string, unknown>[]; columns: string[] }>;
  executeMultiple(sql: string): Promise<unknown>;
}

/** SQL string literal with '' escaping; bytes become X'hex' blobs. */
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) {
    return `X'${Buffer.from(value).toString("hex")}'`;
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Quote an identifier with "" doubling. */
export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

const INTERNAL_RE = /^sqlite_/;
/** Dumped alongside user data — restoring it keeps migration state honest. */
const KEEP_INTERNAL = "_prisma_migrations";

interface ObjectList {
  tables: string[];
  indexes: string[];
  triggers: string[];
}

async function listObjects(client: BackupClient): Promise<ObjectList> {
  const res = await client.execute(
    "SELECT name, type FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type, name"
  );
  const list: ObjectList = { tables: [], indexes: [], triggers: [] };
  for (const row of res.rows) {
    const name = String(row.name);
    if (INTERNAL_RE.test(name) && name !== KEEP_INTERNAL) continue;
    if (row.type === "table") list.tables.push(name);
    else if (row.type === "index") list.indexes.push(name);
    else if (row.type === "trigger") list.triggers.push(name);
  }
  return list;
}

async function objectDdl(client: BackupClient, name: string): Promise<string> {
  const res = await client.execute({
    sql: "SELECT sql FROM sqlite_master WHERE name = ?",
    args: [name],
  });
  return res.rows.length ? String(res.rows[0]!.sql) : "";
}

export interface BackupDump {
  sql: string;
  tableCounts: Record<string, number>;
  checksum: string;
}

/** Full dump of one database through the given client. */
export async function dumpDatabase(client: BackupClient): Promise<BackupDump> {
  const { tables, indexes, triggers } = await listObjects(client);

  const ddl: string[] = [];
  const data: string[] = [];
  const postDdl: string[] = [];
  const tableCounts: Record<string, number> = {};

  for (const table of tables) {
    ddl.push((await objectDdl(client, table)) + ";");
    const rows = await client.execute(`SELECT * FROM ${quoteIdent(table)}`);
    tableCounts[table] = rows.rows.length;
    for (const row of rows.rows) {
      const cols = rows.columns.map((c) => quoteIdent(c)).join(", ");
      const values = rows.columns.map((c) => sqlLiteral(row[c])).join(", ");
      data.push(`INSERT INTO ${quoteIdent(table)} (${cols}) VALUES (${values});`);
    }
  }
  for (const index of indexes) postDdl.push((await objectDdl(client, index)) + ";");
  for (const trigger of triggers) postDdl.push((await objectDdl(client, trigger)) + ";");

  const sql = [
    "-- FocusOS database backup",
    `-- generated_at: ${new Date().toISOString()}`,
    "-- format: schema + data + indexes/triggers + _prisma_migrations, single transaction",
    "PRAGMA foreign_keys=OFF;",
    "BEGIN TRANSACTION;",
    ...ddl,
    ...data,
    ...postDdl,
    "COMMIT;",
    "PRAGMA foreign_keys=ON;",
    "",
  ].join("\n");

  return { sql, tableCounts, checksum: createHash("sha256").update(sql).digest("hex") };
}

/** Replay a dump into an (assumed disposable) target database. */
export async function restoreDatabase(client: BackupClient, sql: string): Promise<void> {
  await client.executeMultiple(sql);
}

export interface CountComparison {
  ok: boolean;
  mismatches: Array<{ table: string; source: number; restored: number }>;
}

/** Strict per-table equality of row counts — the restore proof. */
export function compareCounts(
  source: Record<string, number>,
  restored: Record<string, number>
): CountComparison {
  const mismatches: CountComparison["mismatches"] = [];
  for (const [table, count] of Object.entries(source)) {
    if (restored[table] !== count) {
      mismatches.push({ table, source: count, restored: restored[table] ?? -1 });
    }
  }
  for (const table of Object.keys(restored)) {
    if (!(table in source)) mismatches.push({ table, source: -1, restored: restored[table] });
  }
  return { ok: mismatches.length === 0, mismatches };
}

/** Per-table row counts of the given database. */
export async function countsOf(client: BackupClient): Promise<Record<string, number>> {
  const { tables } = await listObjects(client);
  const out: Record<string, number> = {};
  for (const table of tables) {
    const res = await client.execute(`SELECT COUNT(*) AS n FROM ${quoteIdent(table)}`);
    out[table] = Number(res.rows[0]?.n ?? 0);
  }
  return out;
}

/** Host-only label for file names/logs — the auth token never enters here. */
export function backupTargetLabel(url: string): string {
  if (url.startsWith("libsql://")) {
    try {
      return new URL(url).host.replace(/[^a-zA-Z0-9.-]/g, "_");
    } catch {
      return "remote";
    }
  }
  return "local";
}
