/**
 * Global search service (wave #87 — «جست‌وجوی سراسری واقعی»).
 * ONE real, userId-scoped read per family across the owner's own data:
 * ideas, projects, tasks, risks, decisions, evidence, strategy attempts,
 * pauses, opportunities and financial transactions. Pure substring search
 * on REAL fields (SQLite connector has no case-insensitive contains — for
 * Persian it is exact substring matching, for ASCII LIKE is
 * case-insensitive; the same documented semantics as the ideas search).
 *
 * Honesty rules: no AI in this path (nothing to stage), empty families are
 * simply absent, every href is a REAL route (the wave-#86 merged-tab URLs;
 * ideas keep their real ?q= filter link, projects deep-link to their real
 * detail page), and per-family results are capped (SEARCH_FAMILY_CAP) so a
 * huge ledger can never make the palette heavy. Reads are bounded and
 * ordered by updatedAt desc — the freshest real rows first.
 */
import { db } from "@/lib/db";
import {
  SEARCH_FAMILY_CAP,
  SEARCH_TYPE_HREFS,
  type SearchHit,
  type SearchResponse,
  type SearchType,
} from "@/lib/search-contract";

const take = SEARCH_FAMILY_CAP;

const emptyCounts = (): Record<SearchType, number> => ({
  idea: 0,
  project: 0,
  task: 0,
  risk: 0,
  decision: 0,
  evidence: 0,
  attempt: 0,
  pause: 0,
  opportunity: 0,
  transaction: 0,
});

export async function globalSearch(
  userId: string,
  q: string,
): Promise<SearchResponse> {
  const results: SearchHit[] = [];
  const counts = emptyCounts();

  const push = (
    type: SearchType,
    id: string,
    title: string,
    subtitle: string | null,
    href: string,
  ) => {
    results.push({ type, id, title, subtitle, href });
    counts[type] += 1;
  };

  // Ideas — real ?q= filter link (the ideas page really consumes it).
  const ideas = await db.idea.findMany({
    where: {
      userId,
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    },
    select: { id: true, title: true, category: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const i of ideas) {
    push(
      "idea",
      i.id,
      i.title,
      i.category ? i.category : null,
      `/ideas?q=${encodeURIComponent(i.title)}`,
    );
  }

  // Projects — deep-link to the REAL detail page (never the bare list).
  const projects = await db.project.findMany({
    where: {
      userId,
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const p of projects) {
    push("project", p.id, p.title, null, `/projects/${p.id}`);
  }

  // Tasks — the merged tasks surface (وظایف + برنامهٔ امروز).
  const tasks = await db.task.findMany({
    where: {
      userId,
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const t of tasks) {
    push("task", t.id, t.title, null, SEARCH_TYPE_HREFS.task);
  }

  // Risks — the risks surface (default tab).
  const risks = await db.risk.findMany({
    where: {
      userId,
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const r of risks) {
    push("risk", r.id, r.title, null, SEARCH_TYPE_HREFS.risk);
  }

  // Decisions — the real history tab.
  const decisions = await db.decision.findMany({
    where: { userId, OR: [{ title: { contains: q } }, { reason: { contains: q } }] },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const d of decisions) {
    push("decision", d.id, d.title, null, SEARCH_TYPE_HREFS.decision);
  }

  // Evidence — the real documents tab. (Evidence has no updatedAt column —
  // createdAt is its real ordering field, same as the evidence list route.)
  const evidence = await db.evidence.findMany({
    where: { userId, OR: [{ title: { contains: q } }, { content: { contains: q } }] },
    select: { id: true, title: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  for (const e of evidence) {
    push("evidence", e.id, e.title, null, SEARCH_TYPE_HREFS.evidence);
  }

  // Strategy attempts — the real execution-learning ledger.
  const attempts = await db.strategyAttempt.findMany({
    where: { userId, strategyTitle: { contains: q } },
    select: { id: true, strategyTitle: true, outcome: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const a of attempts) {
    push(
      "attempt",
      a.id,
      a.strategyTitle,
      a.outcome ? a.outcome : null,
      SEARCH_TYPE_HREFS.attempt,
    );
  }

  // Pauses — the real pause ledger tab.
  const pauses = await db.pauseRecord.findMany({
    where: { userId, OR: [{ reason: { contains: q } }, { nextAction: { contains: q } }] },
    select: { id: true, reason: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const p of pauses) {
    push("pause", p.id, p.reason, null, SEARCH_TYPE_HREFS.pause);
  }

  // Opportunities — the real income radar tab.
  const opportunities = await db.opportunity.findMany({
    where: {
      userId,
      OR: [{ title: { contains: q } }, { description: { contains: q } }],
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const o of opportunities) {
    push("opportunity", o.id, o.title, null, SEARCH_TYPE_HREFS.opportunity);
  }

  // Financial transactions — searched on the REAL free-text fields only
  // (category/description); amounts and dates are NEVER search input.
  const transactions = await db.financialTransaction.findMany({
    where: {
      userId,
      OR: [{ description: { contains: q } }, { category: { contains: q } }],
    },
    select: { id: true, description: true, category: true },
    orderBy: { updatedAt: "desc" },
    take,
  });
  for (const t of transactions) {
    const title = t.description ? t.description : t.category;
    push(
      "transaction",
      t.id,
      title,
      t.description && t.category ? t.category : null,
      SEARCH_TYPE_HREFS.transaction,
    );
  }

  return { q, results, counts };
}
