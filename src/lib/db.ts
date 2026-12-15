import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL as PrismaLibSQLNode } from "@prisma/adapter-libsql";
import { PrismaLibSQL as PrismaLibSQLWeb } from "@prisma/adapter-libsql/web";
import { DB_QUERY_TIMEOUT_MS, withTimeout } from "@/lib/db-timeout";
import { READ_MODEL_ACTIONS, withTransientRetry } from "@/lib/db-retry";

/**
 * FocusOS database client.
 * - Local dev / tests:  DATABASE_URL=file:/path/to.db   (LibSQL local file)
 * - Production (Turso): DATABASE_URL=libsql://....turso.io  + DATABASE_AUTH_TOKEN secret
 * The same Prisma schema serves both environments; the adapter is chosen by URL.
 *
 * Workers MUST use the web (fetch) adapter: the node adapter's transport
 * (@libsql/hrana-client over node-fetch sockets) intermittently hangs under
 * workerd — the runtime cancels it with "Worker's code had hung" and the
 * request returns 500. The web build issues plain fetch() calls, which is
 * exactly what Cloudflare recommends for outbound HTTP.
 *
 * Issue #1 RCA hardening (2026-12-04): even the web adapter's fetches can
 * stall, and an UNBOUNDED await is what produced the paired 500s — the hung
 * request gets canceled by the runtime and its promise resolves inside the
 * next request's context. Every model operation and raw query therefore
 * races against DB_QUERY_TIMEOUT_MS below ($allOperations also covers
 * $queryRaw/$executeRaw), so our requests always settle inside their own
 * request context instead of hanging until the runtime cancels them.
 */

type PrismaClientWithTx = PrismaClient & {
  __focusos?: never;
};

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClientWithTx;
};

type PrismaFactory = new (config: { url: string; authToken?: string }) => PrismaLibSQLNode;

function createAdapter(): PrismaLibSQLNode {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Local: file:./db/custom.db — Turso: libsql://<db>-<org>.turso.io"
    );
  }
  if (url.startsWith("libsql://")) {
    const authToken = process.env.DATABASE_AUTH_TOKEN;
    if (!authToken) {
      throw new Error(
        "DATABASE_AUTH_TOKEN is required when DATABASE_URL points to a remote Turso/LibSQL instance."
      );
    }
    // fetch-based transport — safe on Cloudflare Workers (see module docs).
    return new (PrismaLibSQLWeb as unknown as PrismaFactory)({ url, authToken });
  }
  // Local file DB — the web build cannot read files, keep the node adapter.
  return new PrismaLibSQLNode({ url });
}

function createPrismaClient(): PrismaClientWithTx {
  const client = new PrismaClient({
    adapter: createAdapter(),
    log: ["warn", "error"],
  });
  // Issue #1 hardening: bound every database operation with a hard deadline
  // (see module docs). `query(args)` passes the untouched arguments through;
  // a timed-out query rejects with DbTimeoutError, which endpoints surface
  // through the standard error envelope instead of awaiting forever.
  const bounded = client.$extends({
    query: {
      $allOperations({ operation, args, query }) {
        const boundedOnce = () =>
          withTimeout(query(args), DB_QUERY_TIMEOUT_MS, `db:${operation}`);
        // Wave #73: pure reads are safe to re-run verbatim (structural
        // idempotency), so ONE bounded transient retry rides out the
        // documented short Turso DB_TIMEOUT windows (README wave #72/#73).
        // Writes keep the single bounded attempt — their server-side state
        // after a timeout is unknown and a retry could double-apply.
        if (READ_MODEL_ACTIONS.has(operation)) {
          return withTransientRetry(boundedOnce);
        }
        return boundedOnce();
      },
    },
  });
  // The extended client is structurally a superset of PrismaClient but TS
  // cannot express that identity here; the cast keeps the public `db` type
  // (and every call site) unchanged while the runtime wraps every operation.
  return bounded as unknown as PrismaClientWithTx;
}

/**
 * Lazy singleton: on Cloudflare Workers, secrets (process.env bindings) are
 * only populated inside a request context, while module top-level code runs
 * before any request. Creating the client eagerly at import time therefore
 * reads an empty process.env and crashes every route. A Proxy defers creation
 * (and the DATABASE_URL check) to first real use, which always happens inside
 * a request handler — identical behaviour in Node dev and Vitest.
 */
function lazyDb(): PrismaClientWithTx {
  let instance: PrismaClientWithTx | null = null;
  const get = (): PrismaClientWithTx => {
    if (!instance) {
      instance = globalForPrisma.prisma ?? createPrismaClient();
      if (process.env.NODE_ENV !== "production") {
        globalForPrisma.prisma = instance;
      }
    }
    return instance;
  };
  return new Proxy({} as PrismaClientWithTx, {
    get(_target, prop, receiver) {
      const inst = get();
      const value = Reflect.get(inst as object, prop, receiver);
      return typeof value === "function" ? value.bind(inst) : value;
    },
    has(_target, prop) {
      return Reflect.has(get() as object, prop);
    },
  });
}

export const db: PrismaClientWithTx = lazyDb();

export type Transaction = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
