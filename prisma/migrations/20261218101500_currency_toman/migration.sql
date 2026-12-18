-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DailyPlanItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "planId" TEXT NOT NULL,
    "taskId" TEXT,
    "title" TEXT NOT NULL,
    "plannedMinutes" INTEGER NOT NULL DEFAULT 30,
    "order" INTEGER NOT NULL DEFAULT 0,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "movedReason" TEXT NOT NULL DEFAULT '',
    "reasonsJson" TEXT NOT NULL DEFAULT '[]',
    "suggestionScore" REAL NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'SYSTEM',
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DailyPlanItem_planId_fkey" FOREIGN KEY ("planId") REFERENCES "DailyPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DailyPlanItem" ("completedAt", "createdAt", "done", "id", "movedReason", "order", "planId", "plannedMinutes", "reasonsJson", "source", "suggestionScore", "taskId", "title") SELECT "completedAt", "createdAt", "done", "id", "movedReason", "order", "planId", "plannedMinutes", coalesce("reasonsJson", '[]') AS "reasonsJson", "source", "suggestionScore", "taskId", "title" FROM "DailyPlanItem";
DROP TABLE "DailyPlanItem";
ALTER TABLE "new_DailyPlanItem" RENAME TO "DailyPlanItem";
CREATE INDEX "DailyPlanItem_planId_order_idx" ON "DailyPlanItem"("planId", "order");
CREATE TABLE "new_FinancialTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "projectId" TEXT,
    "evidenceId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "kind" TEXT NOT NULL DEFAULT 'ACTUAL',
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TOMAN',
    "category" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT '',
    "occurredAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FinancialTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_FinancialTransaction" ("amount", "category", "createdAt", "currency", "description", "evidenceId", "id", "kind", "occurredAt", "projectId", "source", "status", "type", "updatedAt", "userId") SELECT "amount", "category", "createdAt", "currency", "description", "evidenceId", "id", "kind", "occurredAt", "projectId", "source", "status", "type", "updatedAt", "userId" FROM "FinancialTransaction";
DROP TABLE "FinancialTransaction";
ALTER TABLE "new_FinancialTransaction" RENAME TO "FinancialTransaction";
CREATE INDEX "FinancialTransaction_userId_type_status_idx" ON "FinancialTransaction"("userId", "type", "status");
CREATE TABLE "new_Idea" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "problem" TEXT NOT NULL DEFAULT '',
    "targetCustomer" TEXT NOT NULL DEFAULT '',
    "revenueModel" TEXT NOT NULL DEFAULT '',
    "capitalNotes" TEXT NOT NULL DEFAULT '',
    "difficultyNotes" TEXT NOT NULL DEFAULT '',
    "riskNotes" TEXT NOT NULL DEFAULT '',
    "researchLinks" TEXT NOT NULL DEFAULT '[]',
    "revenuePaths" TEXT NOT NULL DEFAULT '[]',
    "features" TEXT NOT NULL DEFAULT '[]',
    "competitors" TEXT NOT NULL DEFAULT '[]',
    "strengths" TEXT NOT NULL DEFAULT '[]',
    "weaknesses" TEXT NOT NULL DEFAULT '[]',
    "productionSteps" TEXT NOT NULL DEFAULT '[]',
    "advertisingChannels" TEXT NOT NULL DEFAULT '[]',
    "acquisitionChannels" TEXT NOT NULL DEFAULT '[]',
    "category" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'BACKLOG',
    "intakeSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "fieldSources" TEXT NOT NULL DEFAULT '{}',
    "intakeConfirmedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Idea_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Idea" ("acquisitionChannels", "advertisingChannels", "capitalNotes", "category", "competitors", "createdAt", "description", "difficultyNotes", "features", "fieldSources", "id", "intakeConfirmedAt", "intakeSource", "problem", "productionSteps", "researchLinks", "revenueModel", "revenuePaths", "riskNotes", "status", "strengths", "tags", "targetCustomer", "title", "updatedAt", "userId", "weaknesses") SELECT coalesce("acquisitionChannels", '[]') AS "acquisitionChannels", coalesce("advertisingChannels", '[]') AS "advertisingChannels", "capitalNotes", "category", coalesce("competitors", '[]') AS "competitors", "createdAt", "description", "difficultyNotes", coalesce("features", '[]') AS "features", "fieldSources", "id", "intakeConfirmedAt", "intakeSource", "problem", coalesce("productionSteps", '[]') AS "productionSteps", "researchLinks", "revenueModel", coalesce("revenuePaths", '[]') AS "revenuePaths", "riskNotes", "status", coalesce("strengths", '[]') AS "strengths", "tags", "targetCustomer", "title", "updatedAt", "userId", coalesce("weaknesses", '[]') AS "weaknesses" FROM "Idea";
DROP TABLE "Idea";
ALTER TABLE "new_Idea" RENAME TO "Idea";
CREATE INDEX "Idea_userId_status_idx" ON "Idea"("userId", "status");
CREATE INDEX "Idea_userId_updatedAt_idx" ON "Idea"("userId", "updatedAt");
CREATE TABLE "new_LaunchItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'ROADMAP',
    "stance" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "sourceUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LaunchItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LaunchItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LaunchItem" ("action", "createdAt", "detail", "id", "kind", "projectId", "sourceUrl", "stance", "status", "title", "updatedAt", "userId") SELECT "action", "createdAt", "detail", "id", "kind", "projectId", "sourceUrl", "stance", "status", "title", "updatedAt", "userId" FROM "LaunchItem";
DROP TABLE "LaunchItem";
ALTER TABLE "new_LaunchItem" RENAME TO "LaunchItem";
CREATE INDEX "LaunchItem_projectId_kind_idx" ON "LaunchItem"("projectId", "kind");
CREATE TABLE "new_UserSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'LIGHT',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Tehran',
    "dailyCapacityMinutes" INTEGER NOT NULL DEFAULT 180,
    "currency" TEXT NOT NULL DEFAULT 'TOMAN',
    "aiProvider" TEXT,
    "aiMonthlyRequestCap" INTEGER NOT NULL DEFAULT 0,
    "skills" TEXT NOT NULL DEFAULT '[]',
    "weeklyFreeHours" INTEGER NOT NULL DEFAULT 0,
    "budgetCap" INTEGER NOT NULL DEFAULT 0,
    "devices" TEXT NOT NULL DEFAULT '',
    "experienceLevel" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "projectPreferences" TEXT NOT NULL DEFAULT '',
    "automationLevel" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "constraints" TEXT NOT NULL DEFAULT '',
    "shortTermGoals" TEXT NOT NULL DEFAULT '',
    "longTermGoals" TEXT NOT NULL DEFAULT '',
    "profileCompletedAt" DATETIME,
    "focusDefaultMinutes" INTEGER NOT NULL DEFAULT 25,
    "focusDurations" TEXT NOT NULL DEFAULT '[15,25,45,60]',
    "focusDailyGoalMinutes" INTEGER NOT NULL DEFAULT 0,
    "agentMode" TEXT NOT NULL DEFAULT 'OFF',
    "agentPrefs" TEXT NOT NULL DEFAULT '{}',
    "agentKilledAt" DATETIME,
    "agentKillReason" TEXT NOT NULL DEFAULT '',
    "agentPreviousMode" TEXT NOT NULL DEFAULT '',
    "agentLastTickAt" DATETIME,
    "agentActionsDate" TEXT NOT NULL DEFAULT '',
    "agentActionsCount" INTEGER NOT NULL DEFAULT 0,
    "persistenceAttemptsPerStrategy" INTEGER NOT NULL DEFAULT 3,
    "persistenceStrategies" INTEGER NOT NULL DEFAULT 3,
    "persistenceTotalAttempts" INTEGER NOT NULL DEFAULT 9,
    "persistenceTimeBudgetMinutes" INTEGER NOT NULL DEFAULT 0,
    "persistenceCostBudget" INTEGER NOT NULL DEFAULT 0,
    "escalationStaleHours" INTEGER NOT NULL DEFAULT 72,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_UserSettings" ("agentActionsCount", "agentActionsDate", "agentKillReason", "agentKilledAt", "agentLastTickAt", "agentMode", "agentPrefs", "agentPreviousMode", "aiMonthlyRequestCap", "aiProvider", "automationLevel", "budgetCap", "constraints", "createdAt", "currency", "dailyCapacityMinutes", "devices", "escalationStaleHours", "experienceLevel", "focusDailyGoalMinutes", "focusDefaultMinutes", "focusDurations", "id", "longTermGoals", "persistenceAttemptsPerStrategy", "persistenceCostBudget", "persistenceStrategies", "persistenceTimeBudgetMinutes", "persistenceTotalAttempts", "profileCompletedAt", "projectPreferences", "shortTermGoals", "skills", "theme", "timezone", "updatedAt", "userId", "weeklyFreeHours") SELECT "agentActionsCount", "agentActionsDate", "agentKillReason", "agentKilledAt", "agentLastTickAt", "agentMode", "agentPrefs", "agentPreviousMode", "aiMonthlyRequestCap", "aiProvider", "automationLevel", "budgetCap", "constraints", "createdAt", "currency", "dailyCapacityMinutes", "devices", "escalationStaleHours", "experienceLevel", "focusDailyGoalMinutes", "focusDefaultMinutes", "focusDurations", "id", "longTermGoals", "persistenceAttemptsPerStrategy", "persistenceCostBudget", "persistenceStrategies", "persistenceTimeBudgetMinutes", "persistenceTotalAttempts", "profileCompletedAt", "projectPreferences", "shortTermGoals", "skills", "theme", "timezone", "updatedAt", "userId", "weeklyFreeHours" FROM "UserSettings";
DROP TABLE "UserSettings";
ALTER TABLE "new_UserSettings" RENAME TO "UserSettings";
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");
CREATE INDEX "UserSettings_userId_idx" ON "UserSettings"("userId");
-- ── Wave #85 — «ارز را ریال نگذار تومان باشد»: the honest unit conversion ──
-- The ledger and every minor-unit amount were stored in Rial (IRR); Toman is
-- now the product's Iranian currency. Value-preserving conversion: ÷10 with
-- nearest-integer rounding — max deviation 5 Rial (0.5 Toman) on amounts not
-- divisible by 10, recorded here and reversible through the verified
-- pre-migration backup the Deploy chain takes before applying migrations.
--
-- ORDER MATTERS: StrategyAttempt.costSpent follows the OWNER's settings
-- currency (its rows carry no currency column), so it must be converted
-- WHILE the UserSettings row still says IRR — only for those owners, never
-- for USD/EUR preference rows, which are left byte-identical.
UPDATE "StrategyAttempt" SET "costSpent" = ("costSpent" + 5) / 10
  WHERE "costSpent" IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "UserSettings" s
        WHERE s."userId" = "StrategyAttempt"."userId" AND s."currency" = 'IRR'
    );
UPDATE "UserSettings" SET
    "currency" = 'TOMAN',
    "budgetCap" = ("budgetCap" + 5) / 10,
    "persistenceCostBudget" = ("persistenceCostBudget" + 5) / 10
  WHERE "currency" = 'IRR';
UPDATE "FinancialTransaction" SET "currency" = 'TOMAN', "amount" = ("amount" + 5) / 10
  WHERE "currency" = 'IRR';
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
