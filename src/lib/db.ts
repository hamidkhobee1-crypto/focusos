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

export const db: PrismaClientWithTx = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

export type Transaction = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
