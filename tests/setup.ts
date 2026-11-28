import { createRequire } from "node:module";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const { execSync } = require("node:child_process");

const WORKER_ID = process.env.VITEST_WORKER_ID ?? "0";
const TEST_DB = `/home/z/my-project/db/test-${WORKER_ID}.db`;

// Per-worker database: parallel workers never touch the same sqlite file.
process.env.DATABASE_URL = `file:${TEST_DB}`;
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "vitest-fixed-secret-for-tests-only";

const MIGRATIONS_DIR = path.resolve(__dirname, "../prisma/migrations");

export function prepareTestDatabase(): void {
  if (!existsSync(MIGRATIONS_DIR)) {
    throw new Error("prisma/migrations missing — run prisma migrate dev first");
  }
  if (existsSync(TEST_DB)) rmSync(TEST_DB);
  execSync(`bunx prisma migrate deploy`, {
    env: { ...process.env, DATABASE_URL: `file:${TEST_DB}` },
    stdio: "pipe",
    cwd: path.resolve(__dirname, ".."),
  });
}

prepareTestDatabase();
