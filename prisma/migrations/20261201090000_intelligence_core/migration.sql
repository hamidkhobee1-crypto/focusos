-- Intelligence Core (scoring v2 + profile + opportunities + finance kind)
-- Additive only: no column is dropped or renamed; existing rows keep their data.

-- ── Personal Operating Profile ──────────────────────────────────────────────
ALTER TABLE "UserSettings" ADD COLUMN "skills" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "UserSettings" ADD COLUMN "weeklyFreeHours" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "UserSettings" ADD COLUMN "budgetCap" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "UserSettings" ADD COLUMN "devices" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "experienceLevel" TEXT NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "UserSettings" ADD COLUMN "projectPreferences" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "automationLevel" TEXT NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "UserSettings" ADD COLUMN "constraints" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "shortTermGoals" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "longTermGoals" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "profileCompletedAt" DATETIME;

-- ── Idea provenance (AI extraction ≠ user confirmation) ─────────────────────
ALTER TABLE "Idea" ADD COLUMN "intakeSource" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "Idea" ADD COLUMN "fieldSources" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "Idea" ADD COLUMN "intakeConfirmedAt" DATETIME;

-- ── IdeaScore v2: 8 criteria + 3 independent scores ─────────────────────────
-- Migration policy for existing 6-criterion rows:
--   revenue → revenue, feasibility → technicalFeasibility, capital → lowCapital,
--   automation → automation, customerReach → customerReach, speed → testSpeed.
--   problemIntensity / competitiveEdge get neutral 50 AND are recorded in
--   unknownCriteria so the UI shows them honestly as "not yet assessed".
ALTER TABLE "IdeaScore" ADD COLUMN "problemIntensity" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "IdeaScore" ADD COLUMN "technicalFeasibility" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "IdeaScore" ADD COLUMN "lowCapital" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "IdeaScore" ADD COLUMN "testSpeed" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "IdeaScore" ADD COLUMN "competitiveEdge" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "IdeaScore" ADD COLUMN "unknownCriteria" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "IdeaScore" ADD COLUMN "attractivenessScore" REAL NOT NULL DEFAULT 0;
ALTER TABLE "IdeaScore" ADD COLUMN "profileFitScore" REAL NOT NULL DEFAULT 0;
ALTER TABLE "IdeaScore" ADD COLUMN "evidenceScore" REAL NOT NULL DEFAULT 0;

-- Carry existing scores into the renamed/added columns (data-preserving).
UPDATE "IdeaScore"
SET "technicalFeasibility" = "feasibility",
    "lowCapital" = "capital",
    "testSpeed" = "speed",
    "unknownCriteria" = '["problemIntensity","competitiveEdge"]',
    "source" = 'MIGRATED'
WHERE "source" != 'MIGRATED';

-- ── Finance: strict six-way separation ──────────────────────────────────────
-- Existing income/expense rows are real (received/pending/expenses) → ACTUAL.
ALTER TABLE "FinancialTransaction" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'ACTUAL';

-- ── Opportunity Radar ───────────────────────────────────────────────────────
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "sourceUrl" TEXT NOT NULL DEFAULT '',
    "sourceType" TEXT NOT NULL DEFAULT 'MANUAL',
    "credibility" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "pros" TEXT NOT NULL DEFAULT '[]',
    "cons" TEXT NOT NULL DEFAULT '[]',
    "suggestedAction" TEXT NOT NULL DEFAULT '',
    "relatedIdeaId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Opportunity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Opportunity_userId_status_idx" ON "Opportunity"("userId", "status");
