/**
 * Read-only audit probe — settles the wipe-ceiling question with REAL rows.
 * Lists every data.wipe_all audit row (createdAt UTC) for the run-1/2/3 probe
 * accounts, plus their remaining per-user-window counts as the route computes
 * them (createdAt >= now-1h). NO writes anywhere.
 * Usage: bun scripts/audit-probe-rows.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const EMAILS = [
  "probe90-smoke-1797695012@probe.focusos.local",
  "probe90-smoke-1797704797@probe.focusos.local",
];

async function main() {
  const now = Date.now();
  for (const email of EMAILS) {
    const user = await db.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) {
      console.log(`\n${email}: USER NOT FOUND`);
      continue;
    }
    const rows = await db.auditLog.findMany({
      where: { userId: user.id, action: "data.wipe_all" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, meta: true },
    });
    const inWindow = rows.filter(
      (r) => new Date(r.createdAt).getTime() >= now - 3_600_000
    ).length;
    console.log(`\n${email}`);
    console.log(`  rows total: ${rows.length} | in rolling 1h window: ${inWindow}`);
    for (const r of rows) {
      const meta = r.meta as { counts?: Record<string, number> } | null;
      const total = meta?.counts
        ? Object.values(meta.counts).reduce((a, b) => a + b, 0)
        : "?";
      console.log(`  - ${new Date(r.createdAt).toISOString()} (deleted rows: ${total})`);
    }
  }
}

main()
  .catch((e) => {
    console.error("READ-ONLY QUERY FAILED:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
