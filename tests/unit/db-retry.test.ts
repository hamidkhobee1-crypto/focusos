/**
 * Unit — bounded transient retry for READ db operations (wave #73).
 *
 * Wave-72 live evidence recorded short Turso DB_TIMEOUT windows that flipped
 * single requests (and health probes) red while the window was open. The
 * retry is allowed ONLY where it is provably safe: pure-read model
 * operations, only on DbTimeoutError, hard-bounded attempts/backoff/budget,
 * and an unchanged honesty contract — a failure after all attempts stays a
 * real failure, never masked as healthy. Writes are never auto-retried.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DB_READ_RETRY_ATTEMPTS,
  DB_READ_RETRY_BACKOFF_MS,
  DB_READ_RETRY_BUDGET_MS,
  DB_READ_RETRY_JITTER_RATIO,
  READ_MODEL_ACTIONS,
  withTransientRetry,
} from "@/lib/db-retry";
import { DbTimeoutError } from "@/lib/db-timeout";

const timeout = (op: string, ms = 5000) => new DbTimeoutError(op, ms);
const instantSleep = vi.fn(async () => {});
const fixedNow = () => 0;

describe("withTransientRetry — fast paths", () => {
  it("returns the first attempt's value and never sleeps when it succeeds", async () => {
    const sleep = vi.fn(async () => {});
    const fn = vi.fn(async () => ({ id: 7 }));
    await expect(withTransientRetry(fn, { sleep, now: fixedNow })).resolves.toEqual({ id: 7 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries once after a DbTimeoutError and returns the second value", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    let calls = 0;
    const result = await withTransientRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw timeout("db:findMany");
        return "second-attempt";
      },
      { sleep, now: fixedNow },
    );
    expect(result).toBe("second-attempt");
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(
      Math.round(DB_READ_RETRY_BACKOFF_MS * (1 - DB_READ_RETRY_JITTER_RATIO)),
    );
    expect(sleep.mock.calls[0]?.[0]).toBeLessThanOrEqual(
      Math.round(DB_READ_RETRY_BACKOFF_MS * (1 + DB_READ_RETRY_JITTER_RATIO)),
    );
  });
});

describe("withTransientRetry — honesty boundaries", () => {
  it("never retries a real (non-timeout) error and surfaces it untouched", async () => {
    const sleep = vi.fn(async () => {});
    const boom = new Error("unique constraint failed");
    const fn = vi.fn(async () => {
      throw boom;
    });
    await expect(withTransientRetry(fn, { sleep, now: fixedNow })).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("surfaces the LAST DbTimeoutError when every attempt times out", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const first = timeout("db:count", 5000);
    const second = timeout("db:count", 5000);
    let calls = 0;
    const fn = vi.fn(async () => {
      calls += 1;
      throw calls === 1 ? first : second;
    });
    await expect(
      withTransientRetry(fn, { sleep, now: fixedNow, attempts: 2 }),
    ).rejects.toBe(second);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("does not start a retry once the wall-clock budget is spent", async () => {
    const sleep = vi.fn(async () => {});
    const err = timeout("db:findUnique");
    // Elapsed clock already past the budget → the second attempt must not start.
    let tick = 0;
    const now = () => {
      tick += 1;
      return tick === 1 ? 0 : DB_READ_RETRY_BUDGET_MS; // first read: start; second: elapsed
    };
    const fn = vi.fn(async () => {
      throw err;
    });
    await expect(
      withTransientRetry(fn, { sleep, now, attempts: 2 }),
    ).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("withTransientRetry — bounds and determinism", () => {
  it("exposes the documented production bounds", () => {
    expect(DB_READ_RETRY_ATTEMPTS).toBe(2);
    expect(DB_READ_RETRY_BACKOFF_MS).toBe(250);
    expect(DB_READ_RETRY_JITTER_RATIO).toBe(0.4);
    expect(DB_READ_RETRY_BUDGET_MS).toBe(7_500);
  });

  it("produces a deterministic backoff from an injected rng (pin)", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    // rng 0.5 → jitterFactor exactly 1 → wait equals nominal backoff.
    await withTransientRetry(
      async () => {
        throw timeout("db:aggregate");
      },
      { sleep, now: fixedNow, attempts: 1, rng: () => 0.5 },
    ).catch(() => undefined);
    // attempts=1 → no retry, so also assert the no-retry path stays honest.
    expect(sleep).not.toHaveBeenCalled();

    const sleep2 = vi.fn(async (_ms: number) => {});
    await withTransientRetry(
      async () => {
        throw timeout("db:groupBy");
      },
      { sleep: sleep2, now: fixedNow, rng: () => 0.5 },
    ).catch(() => undefined);
    expect(sleep2.mock.calls[0]?.[0]).toBe(DB_READ_RETRY_BACKOFF_MS);
  });

  it("keeps attempts=1 semantics: a single bounded attempt, no sleeps", async () => {
    const sleep = vi.fn(async () => {});
    const err = timeout("db:findFirst");
    const fn = vi.fn(async () => {
      throw err;
    });
    await expect(
      withTransientRetry(fn, { sleep, now: fixedNow, attempts: 1 }),
    ).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("READ_MODEL_ACTIONS — structural idempotency set", () => {
  it("contains exactly the six pure-read Prisma operations", () => {
    expect([...READ_MODEL_ACTIONS].sort()).toEqual(
      ["aggregate", "count", "findFirst", "findMany", "findUnique", "groupBy"].sort(),
    );
  });

  it("never contains a mutating action", () => {
    const mutating = ["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany", "executeRaw", "$queryRaw", "$executeRaw", "$transaction"];
    for (const action of mutating) {
      expect(READ_MODEL_ACTIONS.has(action)).toBe(false);
    }
  });
});

describe("wave-73 wiring — source pins", () => {
  const root = process.cwd();

  it("db.ts routes pure reads through the retry and keeps writes on the single bounded attempt", () => {
    const source = readFileSync(join(root, "src/lib/db.ts"), "utf8");
    expect(source).toContain("READ_MODEL_ACTIONS.has(operation)");
    expect(source).toContain("withTransientRetry(boundedOnce)");
    expect(source).toContain("return boundedOnce();");
  });

  it("health route wraps both probes with the retry while keeping the honest 503", () => {
    const source = readFileSync(join(root, "src/app/api/health/route.ts"), "utf8");
    expect(source.match(/withTransientRetry\(/g)?.length).toBe(2);
    expect(source).toContain('status: dbOk ? 200 : 503');
    expect(source).toContain('db: dbOk ? "ok" : "error"');
  });
});
