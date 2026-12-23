-- Hardening + agent upgrade wave (2026-12-23, UTC): the five-level permission
-- ladder and the real approval queue.
--
-- (1) Mode ladder: OFF stays the master switch (nothing happens, ever); the
--     permission levels become OBSERVER → ADVISOR → COPILOT → OPERATOR →
--     SUPERVISOR. The legacy PILOT level (auto-execute within caps) maps
--     exactly onto OPERATOR, so the data migration below rewrites every row
--     honestly; parseAgentMode keeps mapping a stray PILOT string at
--     read-time as defense in depth.
-- (2) AgentAction: one proposed agent action — COPILOT turns PLAN_ENSURED
--     into a PENDING row the user explicitly approves or rejects; nothing
--     auto-expires into execution. Every transition is audited.
-- (3) UserSettings.lastReminderSweepAt: the reminder sweep's fair-rotation
--     stamp (candidates ordered ASC, never-swept NULLs first — the old
--     orderBy userId asc take N starved every user beyond the batch).

-- DataMigration: legacy PILOT → OPERATOR (identical auto-execute capability).
UPDATE "UserSettings" SET "agentMode" = 'OPERATOR' WHERE "agentMode" = 'PILOT';

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN "lastReminderSweepAt" DATETIME;

-- CreateTable
CREATE TABLE "AgentAction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "detail" TEXT NOT NULL DEFAULT '',
    "decidedAt" DATETIME,
    "executedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AgentAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AgentAction_userId_status_createdAt_idx" ON "AgentAction"("userId", "status", "createdAt");
