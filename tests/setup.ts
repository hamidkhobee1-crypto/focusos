import { execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const PROJECT_ROOT = path.resolve(__dirname, "..");
const DB_DIR = path.join(PROJECT_ROOT, "db");
const WORKER_ID = process.env.VITEST_WORKER_ID ?? "0";
const TEST_DB = path.join(DB_DIR, `test-${WORKER_ID}.db`);

// Per-worker database: parallel workers never touch the same sqlite file.
process.env.DATABASE_URL = `file:${TEST_DB}`;
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "vitest-fixed-secret-for-tests-only";

const MIGRATIONS_DIR = path.resolve(__dirname, "../prisma/migrations");

export function prepareTestDatabase(): void {
  if (!existsSync(MIGRATIONS_DIR)) {
    throw new Error("prisma/migrations missing — run prisma migrate dev first");
  }
  // The sqlite parent directory must exist before migrate deploy — Prisma's
  // engine cannot create it on every CI/filesystem permission layout.
  mkdirSync(DB_DIR, { recursive: true });
  if (existsSync(TEST_DB)) rmSync(TEST_DB);
  execSync(`bunx prisma migrate deploy`, {
    env: { ...process.env, DATABASE_URL: `file:${TEST_DB}` },
    stdio: "pipe",
    cwd: PROJECT_ROOT,
  });
}

prepareTestDatabase();
