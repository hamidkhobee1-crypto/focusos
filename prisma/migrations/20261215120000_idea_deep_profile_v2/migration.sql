-- Wave #67 (2026-12-15, UTC): the idea registration profile goes
-- COMPREHENSIVE (owner request): idea-level strengths (پارامترهای مثبت) and
-- weaknesses each with its fix path (معایب آنها استخراج و در ایده تقویت
-- گردد), the probable production-entry structure (ساختار احتمالی وارد
-- تولید), probable advertising channels and probable customer-acquisition
-- ways. Five additive JSON-array TEXT columns on Idea; defaults keep every
-- legacy row valid and the UI degrades honestly (empty = honestly empty).

-- AlterTable
ALTER TABLE "Idea" ADD COLUMN "strengths" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "weaknesses" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "productionSteps" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "advertisingChannels" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "acquisitionChannels" TEXT DEFAULT '[]';
