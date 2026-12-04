/**
 * Unit — bounded DB waits (Issue #1 RCA hardening).
 *
 * The paired transient 500s in production were hang-cancellations: a request
 * awaited an unresponsive DB call until workerd canceled it as "Worker's code
 * had hung" and its promise resolved inside the NEXT request's context.
 * withTimeout is the app-side fix: every wait is raced against a hard
 * deadline, and the loser's late settlement must NEVER surface as an
 * unhandledRejection after the caller already received DbTimeoutError.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DB_QUERY_TIMEOUT_MS,
  DURABLE_LIMIT_TIMEOUT_MS,
  DbTimeoutError,
  withTimeout,
} from "@/lib/db-timeout";

describe("withTimeout", () => {
  let unhandledCount: number;
  let onUnhandled: (reason: unknown, promise: Promise<unknown>) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    unhandledCount = 0;
    onUnhandled = () => {
      unhandledCount += 1;
    };
    process.on("unhandledRejection", onUnhandled);
  });

  afterEach(() => {
    process.off("unhandledRejection", onUnhandled);
    vi.useRealTimers();
  });

  it("passes a resolved value through unchanged (fast path adds no latency semantics)", async () => {
    const result = await withTimeout(Promise.resolve({ id: 7 }), 1000, "unit:fast");
    expect(result).toEqual({ id: 7 });
  });

  it("passes a rejection through unchanged when the deadline has not passed", async () => {
    const boom = new Error("db said no");
    await expect(withTimeout(Promise.reject(boom), 5000, "unit:reject")).rejects.toBe(boom);
    await vi.advanceTimersByTimeAsync(5000); // timer must not fire afterwards
  });

  it("rejects with DbTimeoutError carrying the operation label when the cap passes", async () => {
    const p = withTimeout(new Promise<string>(() => {}), 1500, "unit:hang");
    const assertion = expect(p).rejects.toBeInstanceOf(DbTimeoutError);
    await vi.advanceTimersByTimeAsync(1500);
    await assertion;
    const err = (await p.then(
      () => {
        throw new Error("must not resolve");
      },
      (e: unknown) => e
    )) as DbTimeoutError;
    expect(err.code).toBe("DB_TIMEOUT");
    expect(err.timedOutOperation).toBe("unit:hang");
    expect(err.message).toContain("1500ms");
    expect(err.message).toContain("unit:hang");
  });

  it("never lets the losing promise surface an unhandledRejection after the timeout", async () => {
    let loserReject!: (e: Error) => void;
    const loser = new Promise<string>((_, rej) => {
      loserReject = rej;
    });
    const p = withTimeout(loser, 1500, "unit:late-loser");
    const assertion = expect(p).rejects.toBeInstanceOf(DbTimeoutError);
    await vi.advanceTimersByTimeAsync(1500);
    await assertion; // timeout won cleanly in the caller's context
    loserReject(new Error("late failure")); // loser settles AFTER the race
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(unhandledCount).toBe(0);
  });

  it("clears the deadline timer once the wrapped promise settles first", async () => {
    const p = withTimeout(Promise.resolve("ok"), 1000, "unit:clear-timer");
    await expect(p).resolves.toBe("ok");
    await vi.advanceTimersByTimeAsync(5000);
    expect(unhandledCount).toBe(0);
  });

  it("keeps the documented caps — production expectations, not magic numbers", () => {
    expect(DB_QUERY_TIMEOUT_MS).toBe(5000);
    expect(DURABLE_LIMIT_TIMEOUT_MS).toBe(1500);
  });
});
