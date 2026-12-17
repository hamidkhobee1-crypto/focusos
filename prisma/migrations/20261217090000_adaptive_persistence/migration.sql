-- Wave #82 — «Adaptive Persistence & Strategy Memory» (موتور پایداری هوشمند و
-- حافظهٔ راهبردها). Only the NEW DDL — pre-existing schema drift never rides a
-- deploy migration (the documented migration discipline of this repo).
--
-- StrategyAttempt: one row per strategy attempt on a task — the Bounded
--   Persistence Engine's ledger. Caps are enforced at START time in code;
--   closing an attempt (recording reality) is never blocked.
-- AdaptiveReviewDecision: the explicit human decision that answers an
--   escalation — the engine never cancels/abandons/retargets on its own.
-- UserSettings: five cap columns with safe defaults (3/3/9, budgets 0 =
--   honestly unbounded, never faked).

-- CreateTable
CREATE TABLE "StrategyAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "strategyTitle" TEXT NOT NULL,
    "strategyKey" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL DEFAULT '',
    "approach" TEXT NOT NULL DEFAULT '',
    "toolsUsed" TEXT NOT NULL DEFAULT '',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" DATETIME,
    "outcome" TEXT,
    "failureCategory" TEXT,
    "failureReason" TEXT,
    "failureEvidence" TEXT,
    "failureConfidence" TEXT,
    "failureTemporality" TEXT,
    "successEvidence" TEXT,
    "resultNote" TEXT,
    "minutesSpent" INTEGER,
    "costSpent" INTEGER,
    "corrections" TEXT NOT NULL DEFAULT '',
    "replacesAttemptId" TEXT,
    "reuseJustification" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StrategyAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StrategyAttempt_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StrategyAttempt_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AdaptiveReviewDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "snapshot" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AdaptiveReviewDecision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AdaptiveReviewDecision_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AdaptiveReviewDecision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable (additive, safe defaults — existing rows keep honest behavior)
ALTER TABLE "UserSettings" ADD COLUMN "persistenceAttemptsPerStrategy" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "UserSettings" ADD COLUMN "persistenceStrategies" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "UserSettings" ADD COLUMN "persistenceTotalAttempts" INTEGER NOT NULL DEFAULT 9;
ALTER TABLE "UserSettings" ADD COLUMN "persistenceTimeBudgetMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "UserSettings" ADD COLUMN "persistenceCostBudget" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "StrategyAttempt_userId_outcome_idx" ON "StrategyAttempt"("userId", "outcome");
CREATE INDEX "StrategyAttempt_taskId_outcome_idx" ON "StrategyAttempt"("taskId", "outcome");
CREATE INDEX "StrategyAttempt_projectId_outcome_idx" ON "StrategyAttempt"("projectId", "outcome");
CREATE INDEX "StrategyAttempt_userId_strategyKey_idx" ON "StrategyAttempt"("userId", "strategyKey");
CREATE INDEX "StrategyAttempt_userId_startedAt_idx" ON "StrategyAttempt"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "AdaptiveReviewDecision_userId_taskId_createdAt_idx" ON "AdaptiveReviewDecision"("userId", "taskId", "createdAt");
CREATE INDEX "AdaptiveReviewDecision_projectId_idx" ON "AdaptiveReviewDecision"("projectId");
