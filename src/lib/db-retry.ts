/**
 * Bounded transient retry for READ database operations — wave #73.
 *
 * The wave-72 live evidence recorded the honest operational reality: Turso
 * occasionally enters short DB_TIMEOUT windows where even bounded (5s) calls
 * fail, health flaps 503 on one domain while the other is green, and then the
 * window closes by itself. The timeout bound (db-timeout.ts) fixed the
 * hang-cancellation class; what remains is the single-window blip that flips
 * a request (or an uptime probe) red for one call.
 *
 * The professional, honest answer is a SMALL retry — and only where retrying
 * is provably safe:
 *  - PURE READ model operations only (findUnique/findFirst/findMany/count/
 *    aggregate/groupBy). Re-running a verbatim read can never duplicate an
 *    effect, so idempotency is structural, not an assumption.
 *  - ONLY on DbTimeoutError. A real database error (constraint violation,
 *    schema drift, auth failure) must surface immediately — a retry must
 *    never mask it or waste the request budget.
 *  - WRITES ARE NEVER AUTO-RETRIED. After a timed-out write the operation may
 *    or may not have landed server-side; blind re-application is exactly how
 *    double-charges and duplicate rows are born. Writes keep the existing
 *    single bounded attempt and their honest 503.
 *  - Every bound is hard: attempts, per-attempt timeout (the existing 5s race
 *    in db.ts), backoff and a wall-clock budget (7.5 s by default — the
 *    default is the production bound, not infinity, so a bare call always
 *    carries it). The retry always settles inside its own request context —
 *    the RCA invariant is never weakened.
 *
 * Honesty contract: a failed probe/request after ALL attempts is still
 * reported as a failure (503), never masked as healthy. The retry shrinks
 * the flap window; it does not fake availability.
 */

import { DbTimeoutError } from "@/lib/db-timeout";

/**
 * Prisma model operations that are pure reads — safe to re-run verbatim.
 * Mutating actions (create/update/upsert/delete/executeRaw/$transaction …)
 * are deliberately absent: after a timeout their server-side state is
 * unknown, so an automatic retry could double-apply an effect.
 */
export const READ_MODEL_ACTIONS: ReadonlySet<string> = new Set([
  "findUnique",
  "findFirst",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

/** Total attempts (1 initial + 1 retry by default). */
export const DB_READ_RETRY_ATTEMPTS = 2;

/** Nominal wait before a retry. */
export const DB_READ_RETRY_BACKOFF_MS = 250;

/** ± fraction applied to the nominal backoff (0.4 → 150–350 ms). */
export const DB_READ_RETRY_JITTER_RATIO = 0.4;

/**
 * Wall-clock budget for the whole retry episode (all attempts + backoffs).
 * The per-attempt 5s deadline still dominates; this budget only refuses to
 * START a retry whose wait would push the episode past the ceiling — so a
 * request always settles inside its own context with a real answer.
 */
export const DB_READ_RETRY_BUDGET_MS = 7_500;

export interface TransientRetryOptions {
  /** Total attempts, minimum 1 (default DB_READ_RETRY_ATTEMPTS). */
  attempts?: number;
  /** Nominal backoff before a retry (default DB_READ_RETRY_BACKOFF_MS). */
  backoffMs?: number;
  /** ± jitter fraction on the backoff (default DB_READ_RETRY_JITTER_RATIO). */
  jitterRatio?: number;
  /** Wall-clock ceiling for the episode (default DB_READ_RETRY_BUDGET_MS). */
  totalBudgetMs?: number;
  /** Injectable sleeper — tests pass an instant no-op. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable rng in [0,1) — tests pin deterministic backoffs. */
  rng?: () => number;
  /** Injectable clock for the budget check — tests drive it manually. */
  now?: () => number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `fn` with bounded retries on DbTimeoutError only.
 *
 * Guarantees:
 *  - success on any attempt → its value is returned;
 *  - a non-timeout error → thrown immediately, never retried;
 *  - DbTimeoutError on the last attempt, or with no budget left → the LAST
 *    DbTimeoutError is thrown (the caller reports an honest failure);
 *  - between attempts exactly one jittered backoff sleep is taken, and only
 *    when the budget still allows it.
 */
export async function withTransientRetry<T>(
  fn: () => Promise<T>,
  options: TransientRetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, Math.floor(options.attempts ?? DB_READ_RETRY_ATTEMPTS));
  const backoffMs = Math.max(0, options.backoffMs ?? DB_READ_RETRY_BACKOFF_MS);
  const jitterRatio = Math.max(0, options.jitterRatio ?? DB_READ_RETRY_JITTER_RATIO);
  const totalBudgetMs = options.totalBudgetMs ?? DB_READ_RETRY_BUDGET_MS;
  const sleep = options.sleep ?? defaultSleep;
  const rng = options.rng ?? Math.random;
  const now = options.now ?? Date.now;

  const startedAt = now();
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      // ONLY the transient timeout class is retried. Anything else is a real
      // answer from the database and must surface untouched.
      if (!(error instanceof DbTimeoutError)) throw error;
      lastError = error;

      const isLastAttempt = attempt === attempts;
      if (isLastAttempt) break;

      // Jittered backoff in [backoffMs × (1 − r), backoffMs × (1 + r)].
      const jitterFactor = 1 + jitterRatio * (rng() * 2 - 1);
      const wait = Math.max(0, Math.round(backoffMs * jitterFactor));

      // Budget guard: never START a retry that cannot finish inside the
      // ceiling. The honest timeout from attempt N is surfaced instead.
      const elapsed = now() - startedAt;
      if (elapsed + wait > totalBudgetMs) break;

      await sleep(wait);
    }
  }

  throw lastError;
}
