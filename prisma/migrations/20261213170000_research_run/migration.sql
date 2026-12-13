-- Research-run history (wave #58) — every SUCCESSFUL real web market-research
-- run is persisted so the user can revisit the exact queries, the honest
-- stats and the real hits with their freshness labels («تاریخچهٔ پژوهش»).
-- ideaId is SetNull: deleting the idea keeps the history honest via the
-- ideaTitle snapshot. Unconfigured/error outcomes are never rows.

CREATE TABLE "ResearchRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "ideaId" TEXT,
    "ideaTitle" TEXT NOT NULL,
    "queries" TEXT NOT NULL,
    "stats" TEXT NOT NULL,
    "hits" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResearchRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ResearchRun_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ResearchRun_userId_createdAt_idx" ON "ResearchRun"("userId", "createdAt");
