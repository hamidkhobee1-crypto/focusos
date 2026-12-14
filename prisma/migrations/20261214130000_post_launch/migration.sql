-- Decision #65 (2026-12-14, UTC): «بعد از ساخت» — the execution system does
-- not end when the build ends. After the project is built, the owner needs a
-- place for income & sales, marketing, critique & the defense-meeting
-- structure, the continue/stop question, defect-fixing & efficiency work and
-- the honest competitive strategy — all as small recorded items on the SAME
-- single project. Additive migration only: a new table + one nullable column.
-- `launchedAt` is set exclusively by completeProject (gatekeeper), which also
-- journals the mandatory reason as Decision(kind EXIT) — the first real code
-- path to status "COMPLETED".

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "launchedAt" DATETIME;

-- CreateTable
CREATE TABLE "LaunchItem" (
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIME,
    "updatedAt" DATETIME NOT NULL,
    FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LaunchItem_projectId_kind_idx" ON "LaunchItem"("projectId", "kind");
