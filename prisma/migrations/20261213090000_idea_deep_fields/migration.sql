-- Wave #57 (2026-12-13, UTC): the deep idea registration profile — the user
-- asked for more parameters on new-idea intake: monetization paths, features
-- the idea offers, and real competitor analysis (capabilities + pros/cons).
-- Three additive JSON-array TEXT columns on Idea; defaults keep every legacy
-- row valid and the UI degrades honestly (empty array = honestly empty).

-- AlterTable
ALTER TABLE "Idea" ADD COLUMN "revenuePaths" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "features" TEXT DEFAULT '[]';
ALTER TABLE "Idea" ADD COLUMN "competitors" TEXT DEFAULT '[]';
