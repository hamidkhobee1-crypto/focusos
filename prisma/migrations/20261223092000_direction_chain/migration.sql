-- Direction chain (2026-12-23, UTC): Vision → Objective → KeyResult →
-- Project → Milestone → Task → Evidence. The chain's top half becomes real:
-- a Vision holds the user's written direction; Objectives decompose it;
-- KeyResults make each objective MEASURABLE (baseline → target with a unit
-- and a manual current value). Projects gain an optional objectiveId —
-- SetNull: removing an objective never deletes a project. All tables are
-- user-scoped and cascade on the user relation. No backfill: empty = honestly
-- not provided yet, never fabricated.

-- CreateTable
CREATE TABLE "Vision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "statement" TEXT NOT NULL DEFAULT '',
    "horizonYear" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Vision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Objective" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "visionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATETIME,
    "endDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Objective_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Objective_visionId_fkey" FOREIGN KEY ("visionId") REFERENCES "Vision" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "KeyResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',
    "baselineValue" REAL NOT NULL DEFAULT 0,
    "targetValue" REAL NOT NULL DEFAULT 0,
    "currentValue" REAL NOT NULL DEFAULT 0,
    "dueDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "KeyResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "KeyResult_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "Objective" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Vision_userId_active_idx" ON "Vision"("userId", "active");
CREATE INDEX "Objective_userId_visionId_status_idx" ON "Objective"("userId", "visionId", "status");
CREATE INDEX "KeyResult_userId_objectiveId_status_idx" ON "KeyResult"("userId", "objectiveId", "status");

-- AlterTable (the Project link — inline REFERENCES, the SQLite ADD COLUMN form)
ALTER TABLE "Project" ADD COLUMN "objectiveId" TEXT REFERENCES "Objective"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Project_objectiveId_idx" ON "Project"("objectiveId");
