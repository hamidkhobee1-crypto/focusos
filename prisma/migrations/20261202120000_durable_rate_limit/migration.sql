-- Durable rate-limit counter (Phase G): one fixed-window bucket per
-- "${name}:${ip}" key, shared by every runtime isolate. Additive only —
-- a brand-new table, no existing table or row is touched.

CREATE TABLE "RateLimitWindow" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "windowStart" INTEGER NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);
