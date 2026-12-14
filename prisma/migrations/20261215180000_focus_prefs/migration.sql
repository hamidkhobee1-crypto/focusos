-- Wave #68 (2026-12-15, UTC): the focus section goes professional
-- (owner request): «بخش تمرکز حرفه‌ای‌تر باشد … و در بخش تنظیمات قابل
-- تغییر و ویرایش باشد». Three additive columns on UserSettings — the
-- session-length options (JSON number[]), the initially-selected length,
-- and a daily focus goal for the new clock-side widget. Defaults keep every
-- legacy row exactly at the original contract ([15,25,45,60] / 25 / no
-- goal); nothing invented, nothing hidden.

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN "focusDefaultMinutes" INTEGER NOT NULL DEFAULT 25;
ALTER TABLE "UserSettings" ADD COLUMN "focusDurations" TEXT NOT NULL DEFAULT '[15,25,45,60]';
ALTER TABLE "UserSettings" ADD COLUMN "focusDailyGoalMinutes" INTEGER NOT NULL DEFAULT 0;
