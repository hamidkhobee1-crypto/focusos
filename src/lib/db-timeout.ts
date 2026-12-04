/**
 * Bounded DB waits — the app-side hardening decided by the Issue #1 RCA
 * (2026-12-04, comment 7405929738).
 *
 * The four paired transient 500s were Workers-runtime hang-cancellations:
 * a request awaited an unresponsive DB call until workerd canceled it as
 * "Worker's code had hung", and its in-flight promise later resolved inside
 * ANOTHER request's context (the cross-request promise-resolution warning).
 * That pairing is exactly what unbounded awaits allow.
 *
 * Cloudflare's own warning suggests the undocumented
 * `no_handle_cross_request_promise_resolution` flag, but we deliberately do
 * NOT set it: it is not on the official compatibility-flags page, and the
 * workers-sdk discussion #13014 (September 2026 reply) reports it merely
 * converts the hang-cancellation into a cross-request I/O error. Instead we
 * bound every wait that is in our control, so our requests always finish in
 * their own context — fast-failing cleanly (or, for the durable rate-limit
 * counter, degrading to the per-isolate L1 window) instead of hanging until
 * the runtime cancels them.
 *
 * workerd supports setTimeout inside request contexts, so this helper is
 * portable to the Cloudflare deployment unchanged (unit-tested with fake
 * timers; the integration suite proves normal queries still pass).
 */

/** Cap for every Prisma model operation and raw query (db.ts extension). */
export const DB_QUERY_TIMEOUT_MS = 5_000;

/** Cap for one full durable rate-limit attempt (3 sequential roundtrips). */
export const DURABLE_LIMIT_TIMEOUT_MS = 1_500;

export class DbTimeoutError extends Error {
  readonly code = "DB_TIMEOUT";
  readonly timedOutOperation: string;

  constructor(operation: string, ms: number) {
    super(`db operation timed out after ${ms}ms: ${operation}`);
    this.name = "DbTimeoutError";
    this.timedOutOperation = operation;
  }
}

/**
 * Race `promise` against a hard deadline. The loser's eventual settlement is
 * marked as handled up-front, so a late rejection can never surface as an
 * unhandledRejection after the caller already received the timeout error.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, operation: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DbTimeoutError(operation, ms)), ms);
  });
  // Attach to the ORIGINAL promise, not a derived chain — this is what marks
  // a post-timeout rejection as handled.
  promise.then(undefined, () => {});
  return Promise.race([promise, deadline]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
