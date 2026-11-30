-- Legacy 6-criterion columns are fully carried over by
-- 20261201090000_intelligence_core (revenue → revenue, feasibility →
-- technicalFeasibility, capital → lowCapital, speed → testSpeed), so the old
-- required columns would only force NULL-violations on v2 writes. Drop them;
-- no user data is lost — every value lives in its v2 column.

UPDATE "IdeaScore"
SET "technicalFeasibility" = "feasibility",
    "lowCapital" = "capital",
    "testSpeed" = "speed"
WHERE "source" = 'MIGRATED';

ALTER TABLE "IdeaScore" DROP COLUMN "feasibility";
ALTER TABLE "IdeaScore" DROP COLUMN "capital";
ALTER TABLE "IdeaScore" DROP COLUMN "speed";
