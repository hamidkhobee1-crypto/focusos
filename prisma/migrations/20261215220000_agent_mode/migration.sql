-- Wave #69 (2026-12-15, UTC): «ایجنت هوشمند» + «کلید قطع اضطراری»
-- (owner request): the software upgrades into an AI-agent-style operator
-- that actively guides the user's work & tasks inside FocusOS, with a
-- persistent emergency kill switch. Eight additive columns on UserSettings —
-- the active mode (OFF by default: the agent NEVER acts uninvited), its
-- bounded JSON prefs, the kill-switch fuse (stamp + recorded reason + frozen
-- previous mode), the last heartbeat, and a tz-day auto-action counter for
-- the daily cap. Defaults keep every legacy row exactly at the original
-- contract (OFF / not killed / zero actions); nothing invented, nothing hidden.

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN "agentMode" TEXT NOT NULL DEFAULT 'OFF';
ALTER TABLE "UserSettings" ADD COLUMN "agentPrefs" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "UserSettings" ADD COLUMN "agentKilledAt" DATETIME;
ALTER TABLE "UserSettings" ADD COLUMN "agentKillReason" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "agentPreviousMode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "agentLastTickAt" DATETIME;
ALTER TABLE "UserSettings" ADD COLUMN "agentActionsDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "agentActionsCount" INTEGER NOT NULL DEFAULT 0;
