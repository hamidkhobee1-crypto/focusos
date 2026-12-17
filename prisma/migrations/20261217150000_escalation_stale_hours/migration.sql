-- Wave #83 — «چرخهٔ بستهٔ اجرا و یادگیری». Only the NEW DDL — pre-existing
-- schema drift never rides a deploy migration (the documented migration
-- discipline of this repo).
--
-- UserSettings: ONE additive column for the wave-#83 stale-escalation
-- reminder threshold. 72h default mirrors PAUSE_STALE_HOURS (wave #80);
-- 0 = the reminder is honestly OFF (never a fake "no stale escalations").

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN "escalationStaleHours" INTEGER NOT NULL DEFAULT 72;
