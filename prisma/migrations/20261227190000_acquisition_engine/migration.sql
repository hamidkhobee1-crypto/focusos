-- P1-W2 (wave 0.31.0) — the acquisition engine grows hands.
-- Additive only: four Revenue Profile columns on UserSettings (§7.1) and one
-- JSON-text acquisition-plan column on Opportunity (§7.4). Every column has
-- a constant default, so existing rows keep their stored values and read the
-- new fields as honest "not provided yet". No table rebuild, no data touch.
ALTER TABLE "UserSettings" ADD COLUMN "languages" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "marketRegion" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "paymentConstraints" TEXT NOT NULL DEFAULT '';
ALTER TABLE "UserSettings" ADD COLUMN "availableResources" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Opportunity" ADD COLUMN "acquisitionPlan" TEXT NOT NULL DEFAULT '{}';
