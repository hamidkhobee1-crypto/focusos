/**
 * Global search service (wave #87 — «جست‌وجوی سراسری واقعی», extended by
 * wave #88 — «فیلترهای پیشنهادی هوشمند + جست‌وجوی داخل متن با هایلایت»).
 * ONE real, userId-scoped read per family across the owner's own data:
 * ideas, projects, tasks, risks, decisions, evidence, strategy attempts,
 * pauses, opportunities and financial transactions. Pure substring search
 * on REAL fields (SQLite connector has no case-insensitive contains — for
 * Persian it is exact substring matching, for ASCII LIKE is
 * case-insensitive; the same documented semantics as the ideas search).
 *
 * Wave #88 additions, all derived from the SAME real read (no extra
 * queries, no AI anywhere in this path — nothing to stage):
 *   - every hit carries matchField: "title" | "body" — whether the query
 *     really matched the rendered heading or ONLY a prose field;
 *   - every hit carries a REAL snippet — the windowed excerpt of the first
 *     prose field that contains the query (idea/project/task/risk/
 *     opportunity description, decision reason, evidence content, pause
 *     next action, transaction description). Deliberately NOT snippeted:
 *     fields already fully rendered elsewhere (the attempt outcome and the
 *     transaction category are the subtitle) and enum values — the snippet
 *     must never duplicate what is already on screen;
 *   - bodyMatchCount counts the hits a title scan would miss;
 *   - suggestions are the smart filter chips, built by the shared pure
 *     buildSuggestions from the REAL returned counts — arithmetic only.
 *
 * Honesty rules unchanged: empty families are simply absent, every href is
 * a REAL route (the wave-#86 merged-tab URLs; ideas keep their real ?q=
 * filter link, projects deep-link to their real detail page), and
 * per-family results are capped (SEARCH_FAMILY_CAP) so a huge ledger can
 * never make the palette heavy. Reads are bounded and ordered by updatedAt
 * desc — the freshest real rows first.
 */
import { db } from "@/lib/db";
import {
  SEARCH_FAMILY_CAP,
  SEARCH_TYPE_HREFS,
  buildSnippet,
  buildSuggestions,
  findMatchIndex,
  type SearchHit,
  type SearchMatchField,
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

  /**
   * Wave #88 push — title/body classification + the real in-text snippet.
   * `bodyText` is the FIRST prose field of the row that really contains the
   * query (pre-windowed by buildSnippet); null when no prose field matched,
   * which for every family except the transaction category-only case also
   * means the match lives in the title. The title check reuses the ONE
   * match-finder so ASCII queries classify exactly like SQLite's LIKE did.
   */
  const push = (
    type: SearchType,
    id: string,
    title: string,
    subtitle: string | null,
    href: string,
    bodyCandidates: string[],
  ) => {
    const snippet: string | null =
      bodyCandidates.map((c) => buildSnippet(c, q)).find((s) => s !== null) ?? null;
    const matchField: SearchMatchField = findMatchIndex(title, q) >= 0 ? "title" : "body";
    results.push({ type, id, title, subtitle, href, matchField, snippet });
    counts[type] += 1;
  };

  // ops(92) — all ten family reads run CONCURRENTLY now. The sequential
  // awaits measured 91ms CPU avg / 253ms max on production (per-op Prisma
  // build + Hrana serialize overhead × 10, each await stalling on the previous
  // round-trip) — and for far-region users the wall time summed ten RTTs.
  // Every findMany is an independent pure read; the db.ts $allOperations
  // wrapper still gives EACH one its own bounded timeout and transient retry
  // (the honesty contract is untouched), and Promise.all turns the wall time
  // into the slowest single read instead of the sum of ten. The pushes below
  // stay in the original family order, so the response shape is bit-identical.
  const [
    ideas,
    projects,
    tasks,
    risks,
    decisions,
    evidence,
    attempts,
    pauses,
    opportunities,
    transactions,
  ] = await Promise.all([
    // Ideas — real ?q= filter link (the ideas page really consumes it).
    db.idea.findMany({
      where: {
        userId,
        OR: [{ title: { contains: q } }, { description: { contains: q } }],
      },
      select: { id: true, title: true, category: true, description: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Projects — deep-link to the REAL detail page (never the bare list).
    db.project.findMany({
      where: {
        userId,
        OR: [{ title: { contains: q } }, { description: { contains: q } }],
      },
      select: { id: true, title: true, description: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Tasks — the merged tasks surface (وظایف + برنامهٔ امروز).
    db.task.findMany({
      where: {
        userId,
        OR: [{ title: { contains: q } }, { description: { contains: q } }],
      },
      select: { id: true, title: true, description: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Risks — the risks surface (default tab).
    db.risk.findMany({
      where: {
        userId,
        OR: [{ title: { contains: q } }, { description: { contains: q } }],
      },
      select: { id: true, title: true, description: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Decisions — the real history tab. The reason IS the prose body.
    db.decision.findMany({
      where: { userId, OR: [{ title: { contains: q } }, { reason: { contains: q } }] },
      select: { id: true, title: true, reason: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Evidence — the real documents tab. (Evidence has no updatedAt column —
    // createdAt is its real ordering field, same as the evidence list route.)
    db.evidence.findMany({
      where: { userId, OR: [{ title: { contains: q } }, { content: { contains: q } }] },
      select: { id: true, title: true, content: true },
      orderBy: { createdAt: "desc" },
      take,
    }),
    // Strategy attempts — the real execution-learning ledger. strategyTitle is
    // the title; the outcome is an enum and the hit's subtitle already, so it
    // is NEVER duplicated as a snippet.
    db.strategyAttempt.findMany({
      where: { userId, strategyTitle: { contains: q } },
      select: { id: true, strategyTitle: true, outcome: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Pauses — the real pause ledger tab. The reason is the title; the next
    // action is the prose body a title scan would miss.
    db.pauseRecord.findMany({
      where: { userId, OR: [{ reason: { contains: q } }, { nextAction: { contains: q } }] },
      select: { id: true, reason: true, nextAction: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Opportunities — the real income radar tab.
    db.opportunity.findMany({
      where: {
        userId,
        OR: [{ title: { contains: q } }, { description: { contains: q } }],
      },
      select: { id: true, title: true, description: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
    // Financial transactions — searched on the REAL free-text fields only
    // (category/description); amounts and dates are NEVER search input.
    db.financialTransaction.findMany({
      where: {
        userId,
        OR: [{ description: { contains: q } }, { category: { contains: q } }],
      },
      select: { id: true, description: true, category: true },
      orderBy: { updatedAt: "desc" },
      take,
    }),
  ]);

  for (const i of ideas) {
    push(
      "idea",
      i.id,
      i.title,
      i.category ? i.category : null,
      `/ideas?q=${encodeURIComponent(i.title)}`,
      [i.description ?? ""],
    );
  }

  for (const p of projects) {
    push("project", p.id, p.title, null, `/projects/${p.id}`, [p.description ?? ""]);
  }

  for (const t of tasks) {
    push("task", t.id, t.title, null, SEARCH_TYPE_HREFS.task, [t.description ?? ""]);
  }

  for (const r of risks) {
    push("risk", r.id, r.title, null, SEARCH_TYPE_HREFS.risk, [r.description ?? ""]);
  }

  for (const d of decisions) {
    push("decision", d.id, d.title, null, SEARCH_TYPE_HREFS.decision, [d.reason ?? ""]);
  }

  for (const e of evidence) {
    push("evidence", e.id, e.title, null, SEARCH_TYPE_HREFS.evidence, [e.content ?? ""]);
  }

  for (const a of attempts) {
    push(
      "attempt",
      a.id,
      a.strategyTitle,
      a.outcome ? a.outcome : null,
      SEARCH_TYPE_HREFS.attempt,
      [],
    );
  }

  for (const p of pauses) {
    push("pause", p.id, p.reason, null, SEARCH_TYPE_HREFS.pause, [p.nextAction ?? ""]);
  }

  for (const o of opportunities) {
    push("opportunity", o.id, o.title, null, SEARCH_TYPE_HREFS.opportunity, [
      o.description ?? "",
    ]);
  }

  for (const t of transactions) {
    const title = t.description ? t.description : t.category;
    push(
      "transaction",
      t.id,
      title,
      t.description && t.category ? t.category : null,
      SEARCH_TYPE_HREFS.transaction,
      [t.description ?? ""],
    );
  }

  const bodyMatchCount = results.filter((r) => r.matchField === "body").length;

  return {
    q,
    results,
    counts,
    bodyMatchCount,
    suggestions: buildSuggestions(counts, bodyMatchCount),
  };
}
