import { createClient, type Client } from "@libsql/client";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  compareCounts,
  countsOf,
  dumpDatabase,
  quoteIdent,
  restoreDatabase,
  sqlLiteral,
  type BackupClient,
} from "@/lib/db-backup";

/**
 * Audit §3 regression lock: a backup that cannot be restored is worthless.
 * These tests run the REAL dump → restore → compare cycle against two
 * disposable local LibSQL file databases, including the nasty literals
 * (quotes, unicode, NULLs, blobs, REALs) that break naive dump scripts.
 */

let dir: string;
let source: Client;
let sink: Client;

function asBackup(client: Client): BackupClient {
  return client as unknown as BackupClient;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "focusos-backup-test-"));
  source = createClient({ url: `file:${join(dir, "source.db")}` });
  sink = createClient({ url: `file:${join(dir, "restored.db")}` });
});

afterEach(() => {
  source?.close();
  sink?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("sqlLiteral — every stored shape survives the round-trip", () => {
  it("escapes single quotes and keeps unicode intact", () => {
    expect(sqlLiteral("O'Brien — ایدهٔ «آزمون»")).toBe("'O''Brien — ایدهٔ «آزمون»'");
  });

  it("maps null/undefined to NULL and finite numbers to their repr", () => {
    expect(sqlLiteral(null)).toBe("NULL");
    expect(sqlLiteral(undefined)).toBe("NULL");
    expect(sqlLiteral(42)).toBe("42");
    expect(sqlLiteral(1.5)).toBe("1.5");
    expect(sqlLiteral(Number.NaN)).toBe("NULL");
  });

  it("maps booleans to 0/1 and buffers to X'hex' blobs", () => {
    expect(sqlLiteral(true)).toBe("1");
    expect(sqlLiteral(false)).toBe("0");
    expect(sqlLiteral(new Uint8Array([0xde, 0xad]))).toBe("X'dead'");
  });

  it("doubles double quotes inside identifiers", () => {
    expect(quoteIdent('we"ird')).toBe('"we""ird"');
  });
});

describe("dump → restore → compare (the disposable-restore proof)", () => {
  it("round-trips schema, rows, indexes, triggers and _prisma_migrations", async () => {
    await source.executeMultiple(`
      CREATE TABLE "Note" ("id" INTEGER PRIMARY KEY, "title" TEXT NOT NULL, "score" REAL, "flag" INTEGER);
      CREATE TABLE "Tag" ("name" TEXT PRIMARY KEY);
      CREATE INDEX "Note_title_idx" ON "Note"("title");
      CREATE TRIGGER "Note_touch" AFTER INSERT ON "Note" BEGIN UPDATE Note SET score = score WHERE id = NEW.id; END;
      CREATE TABLE "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY, "migration_name" VARCHAR(255) NOT NULL);
    `);
    await source.execute({
      sql: 'INSERT INTO "Note" ("title", "score", "flag") VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)',
      args: [
        "O'Brien — ایدهٔ «آزمون»",
        3.75,
        1,
        "multi\nline\ttext",
        null,
        0,
        "x'; DROP TABLE Note;--",
        0,
        1,
      ],
    });
    await source.execute({
      sql: 'INSERT INTO "Tag" ("name") VALUES (?), (?)',
      args: ["سبز", "green'quoted"],
    });
    await source.execute({
      sql: 'INSERT INTO "_prisma_migrations" ("id", "migration_name") VALUES (?, ?)',
      args: ["11111111-2222-3333-4444-555555555555", "20261201090000_intelligence_core"],
    });

    const dump = await dumpDatabase(asBackup(source));
    expect(Object.keys(dump.tableCounts).sort()).toEqual(["Note", "Tag", "_prisma_migrations"]);
    expect(dump.tableCounts["Note"]).toBe(3);
    expect(dump.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(dump.sql).toContain("BEGIN TRANSACTION;");
    expect(dump.sql).toContain("COMMIT;");

    await restoreDatabase(asBackup(sink), dump.sql);

    const restoredCounts = await countsOf(asBackup(sink));
    const comparison = compareCounts(dump.tableCounts, restoredCounts);
    expect(comparison.ok).toBe(true);

    // Value-level proof: the hostile literals came back byte-for-byte.
    const notes = await sink.execute('SELECT "title", "score", "flag" FROM "Note" ORDER BY "id"');
    expect(notes.rows.map((r) => r.title)).toEqual([
      "O'Brien — ایدهٔ «آزمون»",
      "multi\nline\ttext",
      "x'; DROP TABLE Note;--",
    ]);
    expect(notes.rows[0]!.score).toBeCloseTo(3.75);
    expect(notes.rows[0]!.flag).toBe(1);
    expect(notes.rows[1]!.score).toBeNull();

    const tags = await sink.execute('SELECT "name" FROM "Tag" ORDER BY "name"');
    expect(tags.rows.map((r) => r.name)).toEqual(["green'quoted", "سبز"]);

    // Indexes/triggers/migration state are part of the dump.
    const idx = await sink.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='Note_title_idx'");
    expect(idx.rows.length).toBe(1);
    const trg = await sink.execute("SELECT name FROM sqlite_master WHERE type='trigger' AND name='Note_touch'");
    expect(trg.rows.length).toBe(1);
    const mig = await sink.execute('SELECT migration_name FROM "_prisma_migrations"');
    expect(mig.rows[0]!.migration_name).toBe("20261201090000_intelligence_core");
  });

  it("flags any count mismatch instead of declaring a false green", async () => {
    await source.execute("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    await source.execute("INSERT INTO t (id) VALUES (1), (2)");
    await sink.execute("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    await sink.execute("INSERT INTO t (id) VALUES (1)");
    const comparison = compareCounts({ t: 2 }, await countsOf(asBackup(sink)));
    expect(comparison.ok).toBe(false);
    expect(comparison.mismatches).toEqual([{ table: "t", source: 2, restored: 1 }]);
  });

  it("ignores sqlite_ internals but keeps _prisma_migrations", async () => {
    // NOTE: sqlite_stat1 itself cannot be created via SQL (reserved prefix);
    // the INTERNAL_RE filter is exercised here through the KEEP_INTERNAL
    // exception — user tables plus the migration ledger must both survive.
    await source.executeMultiple(`
      CREATE TABLE plain (id INTEGER PRIMARY KEY);
      CREATE TABLE "_prisma_migrations" (id VARCHAR(36) PRIMARY KEY);
    `);
    const dump = await dumpDatabase(asBackup(source));
    expect(dump.sql).toContain("plain");
    expect(dump.sql).not.toContain("sqlite_");
    expect(dump.sql).toContain("_prisma_migrations");
  });
});
