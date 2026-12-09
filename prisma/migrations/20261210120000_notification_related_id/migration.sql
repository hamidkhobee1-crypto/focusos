-- Deadline reminders (decision #43) — notifications gain an optional
-- `relatedId` so a reminder can be tied to the exact task it belongs to.
-- Idempotent reminder sync dedupes on (userId, type, relatedId): a task due
-- soon notifies exactly once, no matter how many times the bell polls.

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "relatedId" TEXT;

-- CreateIndex
CREATE INDEX "Notification_userId_type_relatedId_idx" ON "Notification"("userId", "type", "relatedId");
