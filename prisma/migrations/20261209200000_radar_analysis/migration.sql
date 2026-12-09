-- Radar analysis history (decision #40) — every AI revenue-radar run is
-- persisted so the user can revisit past hypotheses («تاریخچهٔ تحلیل»).
-- ideaId is SetNull: deleting the idea keeps the history honest via the
-- ideaTitle snapshot.

CREATE TABLE "RadarAnalysis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "ideaId" TEXT,
    "ideaTitle" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "proposals" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RadarAnalysis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RadarAnalysis_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "Idea" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "RadarAnalysis_userId_createdAt_idx" ON "RadarAnalysis"("userId", "createdAt");
