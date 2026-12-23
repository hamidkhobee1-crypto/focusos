-- Reconciliation wave 0.27.1-E: the COPILOT real approval flow.
-- Additive only: one new table, no existing row or column touched.
-- The unique dedupeKey index is the once-per-day idempotency authority —
-- a racing second tick loses with an honest P2002 skip, never a duplicate
-- pending approval.

-- CreateTable
CREATE TABLE "AgentAction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PLAN_SUGGESTION',
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "detail" TEXT NOT NULL DEFAULT '',
    "dedupeKey" TEXT NOT NULL,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AgentAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentAction_dedupeKey_key" ON "AgentAction"("dedupeKey");

-- CreateIndex
CREATE INDEX "AgentAction_userId_status_createdAt_idx" ON "AgentAction"("userId", "status", "createdAt");
