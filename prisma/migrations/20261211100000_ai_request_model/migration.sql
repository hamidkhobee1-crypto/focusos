-- AI health ledger (2026-12-11 independent audit §4): AIRequest gains the
-- producing model id and a global createdAt index so /api/ai/status can
-- aggregate provider health, latency and usage honestly. Additive only —
-- legacy rows read as model = NULL.

-- AlterTable
ALTER TABLE "AIRequest" ADD COLUMN "model" TEXT;

-- CreateIndex
CREATE INDEX "AIRequest_createdAt_idx" ON "AIRequest"("createdAt");
