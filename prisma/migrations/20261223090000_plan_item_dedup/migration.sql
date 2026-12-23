-- Hardening wave (2026-12-23, UTC): idempotency for the daily plan.
-- The agent's PLAN_ENSURED action and the planner's generate endpoint were
-- check-then-act: two concurrent ticks/requests could both see an empty plan
-- and each insert the same SYSTEM (planId, taskId) row. The unique index
-- makes the write itself idempotent — a losing duplicate fails with P2002 and
-- the code treats it as "already planned" instead of silently doubling the
-- work. Manual items (taskId NULL) are never constrained: SQLite unique
-- indexes allow multiple NULLs, so user-authored rows keep their freedom.
-- Data safety: any duplicate rows that already exist (same plan, same task)
-- are removed first — the EARLIEST row per (planId, taskId) is kept (lowest
-- rowid = oldest insert), honoring the user's history; done rows follow the
-- same rule and keep their first record.

-- Remove duplicates (taskId IS NOT NULL only), keeping the earliest row.
DELETE FROM "DailyPlanItem"
WHERE "taskId" IS NOT NULL
  AND "rowid" NOT IN (
    SELECT MIN("rowid") FROM "DailyPlanItem" WHERE "taskId" IS NOT NULL GROUP BY "planId", "taskId"
  );

-- CreateIndex
CREATE UNIQUE INDEX "DailyPlanItem_planId_taskId_key" ON "DailyPlanItem"("planId", "taskId");
