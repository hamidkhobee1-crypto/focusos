import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

/**
 * FocusOS database client.
 * - Local dev / tests:  DATABASE_URL=file:/path/to.db   (LibSQL local file)
 * - Production (Turso): DATABASE_URL=libsql://....turso.io  + DATABASE_AUTH_TOKEN secret
 * The same Prisma schema and the same driver adapter serve both, so migrations
 * generated locally run unchanged against Turso via `prisma migrate deploy`.
 */

type PrismaClientWithTx = PrismaClient & {
  __focusos?: never;
};

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClientWithTx;
};

function createAdapter(): PrismaLibSQL {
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
    // adapter-libsql v6 accepts the client config directly and builds the client.
    return new PrismaLibSQL({ url, authToken });
  }
  return new PrismaLibSQL({ url });
}

function createPrismaClient(): PrismaClientWithTx {
  return new PrismaClient({
    adapter: createAdapter(),
    log: ["warn", "error"],
  }) as PrismaClientWithTx;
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
