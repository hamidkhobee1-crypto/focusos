-- Security-audit fix (agent concurrency). ONE additive, nullable column:
-- the per-user agent tick lease. The old engine had NO serialization between
-- concurrent heartbeats for the SAME user (page poll + scheduled sweep, or
-- two tabs): both read planItems === 0 and both wrote PLAN_ENSURED items, and
-- the deadline-warning dedupe raced check-then-create. The lease is acquired
-- by one atomic conditional UPDATE (no row = lease free; stale lease = TTL
-- expired) and only the winner runs the tick — duplicates are impossible by
-- construction, not by hope. Null = no tick in flight; every existing row
-- keeps working unchanged (purely additive).
ALTER TABLE "UserSettings" ADD COLUMN "agentTickLeaseAt" DATETIME;
