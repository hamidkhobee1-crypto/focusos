/**
 * FocusOS — Apply Prisma migrations to a remote Turso/LibSQL database.
 *
 * Why this script exists: `prisma migrate deploy` rejects `libsql://` URLs for
 * the sqlite provider (CLI validation), while the runtime uses the LibSQL
 * driver adapter. This script applies the same migration files over the
 * libsql HTTP protocol and records them in `_prisma_migrations` so migration
 * state stays consistent everywhere.
 *
 * Usage:
 *   DATABASE_URL=libsql://<db>.turso.io DATABASE_AUTH_TOKEN=<token> \
 *     bun scripts/turso-migrate.mjs
 */
import { createClient } from "@libsql/client";
import { readdirSync, readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";

const url = process.env.DATABASE_URL;
if (!url?.startsWith("libsql://")) {
  console.error("DATABASE_URL must be a libsql:// Turso URL");
  process.exit(1);
}
if (!process.env.DATABASE_AUTH_TOKEN) {
  console.error("DATABASE_AUTH_TOKEN is required for a remote Turso database");
  process.exit(1);
}

const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
const MIGRATIONS_DIR = new URL("../prisma/migrations/", import.meta.url).pathname;

const dirs = readdirSync(MIGRATIONS_DIR)
  .filter((d) => /^\d{14}_/.test(d))
  .sort();
console.log("migrations found:", dirs.join(", ") || "(none)");

await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS _prisma_migrations (
  id VARCHAR(36) PRIMARY KEY NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  finished_at DATETIME,
  migration_name VARCHAR(255) NOT NULL,
  logs TEXT,
  rolled_back_at DATETIME,
  started_at DATETIME NOT NULL DEFAULT current_timestamp,
  applied_steps_count INTEGER UNSIGNED NOT NULL DEFAULT 0
);`);

const appliedRows = await client.execute(
  "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL"
);
const applied = new Set(appliedRows.rows.map((r) => r.migration_name));

for (const d of dirs) {
  if (applied.has(d)) {
    console.log("skip (already applied):", d);
    continue;
  }
  const sql = readFileSync(`${MIGRATIONS_DIR}${d}/migration.sql`, "utf8");
  await client.executeMultiple(sql);
  await client.execute({
    sql: "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (?, ?, current_timestamp, ?, 1)",
    args: [randomUUID(), createHash("sha256").update(sql).digest("hex"), d],
  });
  console.log("applied:", d);
}

const tables = await client.execute(
  "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
);
console.log(
  "tables:",
  tables.rows.map((r) => r.name).join(", ")
);
console.log("migration: OK");
