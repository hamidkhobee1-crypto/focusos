-- Wave #80 — «دفتر توقف‌ها» (Pause Intelligence — the Recovery Engine).
-- Only the new table's DDL — pre-existing schema drift never rides a deploy
-- migration (the documented migration discipline of this repo).

-- CreateTable
CREATE TABLE "PauseRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "nextAction" TEXT NOT NULL,
    "pausedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "resolution" TEXT,
    "focusSessionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PauseRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PauseRecord_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PauseRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PauseRecord_focusSessionId_fkey" FOREIGN KEY ("focusSessionId") REFERENCES "FocusSession" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PauseRecord_userId_resolvedAt_idx" ON "PauseRecord"("userId", "resolvedAt");
CREATE INDEX "PauseRecord_taskId_resolvedAt_idx" ON "PauseRecord"("taskId", "resolvedAt");
CREATE INDEX "PauseRecord_projectId_idx" ON "PauseRecord"("projectId");
CREATE INDEX "PauseRecord_pausedAt_idx" ON "PauseRecord"("pausedAt");

-- CreateIndex (one-to-one link: one session abandonment explains one record)
CREATE UNIQUE INDEX "PauseRecord_focusSessionId_key" ON "PauseRecord"("focusSessionId");
