-- Wave #52 (audit §5 — real market research): RadarAnalysis gains the
-- advisory market structure (segments/pricingOptions/competitorTypes/
-- channels) so the analysis history renders it like the live response.
-- Additive only — legacy rows read as market = NULL and the UI degrades
-- honestly (never fabricated).

-- AlterTable
ALTER TABLE "RadarAnalysis" ADD COLUMN "market" TEXT;
