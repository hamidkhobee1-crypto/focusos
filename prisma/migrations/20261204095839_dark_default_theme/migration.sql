-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IdeaScore" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "revenue" INTEGER NOT NULL,
    "problemIntensity" INTEGER NOT NULL,
    "technicalFeasibility" INTEGER NOT NULL,
    "lowCapital" INTEGER NOT NULL,
    "automation" INTEGER NOT NULL,
    "customerReach" INTEGER NOT NULL,
    "testSpeed" INTEGER NOT NULL,
    "competitiveEdge" INTEGER NOT NULL,
    "unknownCriteria" TEXT NOT NULL DEFAULT '[]',
    "attractivenessScore" REAL NOT NULL DEFAULT 0,
    "profileFitScore" REAL NOT NULL DEFAULT 0,
    "evidenceScore" REAL NOT NULL DEFAULT 0,
    "finalScore" REAL NOT NULL,
    "strengths" TEXT NOT NULL DEFAULT '',
    "weaknesses" TEXT NOT NULL DEFAULT '',
    "costEstimate" TEXT NOT NULL DEFAULT '',
    "timeEstimate" TEXT NOT NULL DEFAULT '',
    "assumptions" TEXT NOT NULL DEFAULT '',
    "missingInfo" TEXT NOT NULL DEFAULT '',
    "risks" TEXT NOT NULL DEFAULT '',
    "nextResearchAction" TEXT NOT NULL DEFAULT '',
    "rationale" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IdeaScore_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IdeaScore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_IdeaScore" ("assumptions", "attractivenessScore", "automation", "competitiveEdge", "costEstimate", "createdAt", "customerReach", "evidenceScore", "finalScore", "id", "ideaId", "lowCapital", "missingInfo", "nextResearchAction", "problemIntensity", "profileFitScore", "rationale", "revenue", "risks", "source", "strengths", "technicalFeasibility", "testSpeed", "timeEstimate", "unknownCriteria", "updatedAt", "userId", "weaknesses") SELECT "assumptions", "attractivenessScore", "automation", "competitiveEdge", "costEstimate", "createdAt", "customerReach", "evidenceScore", "finalScore", "id", "ideaId", "lowCapital", "missingInfo", "nextResearchAction", "problemIntensity", "profileFitScore", "rationale", "revenue", "risks", "source", "strengths", "technicalFeasibility", "testSpeed", "timeEstimate", "unknownCriteria", "updatedAt", "userId", "weaknesses" FROM "IdeaScore";
DROP TABLE "IdeaScore";
ALTER TABLE "new_IdeaScore" RENAME TO "IdeaScore";
CREATE UNIQUE INDEX "IdeaScore_ideaId_key" ON "IdeaScore"("ideaId");
CREATE INDEX "IdeaScore_userId_idx" ON "IdeaScore"("userId");
CREATE TABLE "new_UserSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'DARK',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Tehran',
    "dailyCapacityMinutes" INTEGER NOT NULL DEFAULT 180,
    "currency" TEXT NOT NULL DEFAULT 'IRR',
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_UserSettings" ("aiMonthlyRequestCap", "aiProvider", "automationLevel", "budgetCap", "constraints", "createdAt", "currency", "dailyCapacityMinutes", "devices", "experienceLevel", "id", "longTermGoals", "profileCompletedAt", "projectPreferences", "shortTermGoals", "skills", "theme", "timezone", "updatedAt", "userId", "weeklyFreeHours") SELECT "aiMonthlyRequestCap", "aiProvider", "automationLevel", "budgetCap", "constraints", "createdAt", "currency", "dailyCapacityMinutes", "devices", "experienceLevel", "id", "longTermGoals", "profileCompletedAt", "projectPreferences", "shortTermGoals", "skills", "theme", "timezone", "updatedAt", "userId", "weeklyFreeHours" FROM "UserSettings";
DROP TABLE "UserSettings";
ALTER TABLE "new_UserSettings" RENAME TO "UserSettings";
CREATE UNIQUE INDEX "UserSettings_userId_key" ON "UserSettings"("userId");
CREATE INDEX "UserSettings_userId_idx" ON "UserSettings"("userId");
-- Dark-first decision (2026-12-04): rows that still carry the legacy lowercase
-- default 'system' — a value the validation schema has ALWAYS rejected, only
-- ever produced by the old column default at registration — belong to users
-- who never picked a theme. They are normalized to the new dark-first default.
-- Explicit choices (including uppercase 'SYSTEM', "follow the device") are
-- preserved untouched.
UPDATE "UserSettings" SET "theme" = 'DARK' WHERE "theme" = 'system';
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
