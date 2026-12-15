-- Wave #74b — server-managed config (VAPID keypair lives here; see the
-- ServerConfig model docs and README #74(8)). Only the new table's DDL —
-- pre-existing schema drift never rides a deploy migration.

-- CreateTable
CREATE TABLE "ServerConfig" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
