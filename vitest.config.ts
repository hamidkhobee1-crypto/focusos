import { defineConfig } from "vitest/config";
import path from "node:path";

// Test environment: local LibSQL file database, isolated from the dev database.
// Each vitest worker gets its OWN db file (setup.ts appends the worker id), so
// parallel workers never race on one sqlite file.
// Portable default: <project>/db/test.db — no hardcoded absolute paths, so CI
// (any checkout dir) and any contributor machine behave identically.
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `file:${path.resolve(__dirname, "db/test.db")}`;
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "vitest-fixed-secret-for-tests-only";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 60000,
    globals: false,
    setupFiles: ["tests/setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
