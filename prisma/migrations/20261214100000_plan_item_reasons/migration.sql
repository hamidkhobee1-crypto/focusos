-- Decision #64 (2026-12-14, UTC): «اقدام امروز» must give the user real
-- «راه انجام» guidance and possible resources with links — not just a
-- checklist. The daily-suggest engine already computes honest per-task
-- reasons («چرا این اقدام؟») at generation time; this column persists them
-- with the item so they survive reloads. Additive TEXT default '[]' keeps
-- every legacy row valid (empty array = honestly no stored reason).

-- AlterTable
ALTER TABLE "DailyPlanItem" ADD COLUMN "reasonsJson" TEXT DEFAULT '[]';
