-- Notifications + profile picture (decision #39). Additive only:
-- a brand-new table plus one nullable column — existing rows and sessions
-- are untouched, nobody is logged out, no data is rewritten.

-- Profile picture: size-capped image data-URL (server-validated PNG/JPEG/WebP
-- after client-side downscale). NULL = no picture, the UI falls back to the
-- initial-letter avatar.
ALTER TABLE "User" ADD COLUMN "avatar" TEXT;

-- In-app notifications, written best-effort by merge/score/opportunity flows.
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "linkUrl" TEXT,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
