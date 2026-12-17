-- Wave #84 — «استفادهٔ واقعی از اجرا و یادگیری برای انباشت دادهٔ حقیقی».
-- ONE additive column: the ledger now distinguishes the FACTUAL auto record
-- of a real IN_PROGRESS start (autoOpened = true, written inside the task
-- PATCH transaction by ensureAutoOpenedAttempt) from a deliberate strategy
-- attempt. Defaults keep every existing row a deliberate record — no data
-- rewrite, purely additive.
ALTER TABLE "StrategyAttempt" ADD COLUMN "autoOpened" BOOLEAN NOT NULL DEFAULT false;
