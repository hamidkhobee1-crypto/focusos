-- P1-W3 wave 0.32.0 — the structured post-sale feedback loop (the item the
-- 0.31.0 boundaries honestly deferred). CustomerFeedback only: a brand-new
-- table, additive by construction. No existing table is rebuilt, no existing
-- column is touched, no row is rewritten — every existing record reads
-- exactly as before. The ledger keeps its meaning: deleting a customer
-- Cascades their feedback log, while their transactions survive with
-- customerId=NULL (SetNull, unchanged from 0.30.0).

-- CreateTable
CREATE TABLE "CustomerFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "changeProposal" TEXT NOT NULL DEFAULT '',
    "occurredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CustomerFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CustomerFeedback_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CustomerFeedback_userId_idx" ON "CustomerFeedback"("userId");

-- CreateIndex
CREATE INDEX "CustomerFeedback_customerId_idx" ON "CustomerFeedback"("customerId");
