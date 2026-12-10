-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "linkUrl" TEXT,
    "relatedId" TEXT,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Notification" ("body", "createdAt", "id", "linkUrl", "readAt", "relatedId", "title", "type", "userId") SELECT "body", "createdAt", "id", "linkUrl", "readAt", "relatedId", "title", "type", "userId" FROM "Notification";
DROP TABLE "Notification";
ALTER TABLE "new_Notification" RENAME TO "Notification";
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
CREATE INDEX "Notification_userId_type_relatedId_idx" ON "Notification"("userId", "type", "relatedId");
CREATE TABLE "new_UserSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'LIGHT',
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
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
