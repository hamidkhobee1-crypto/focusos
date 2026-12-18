/**
 * Integration — wave #88: «فیلترهای پیشنهادی هوشمند + جست‌وجوی داخل متن با
 * هایلایت» — the extended global search against the REAL database, mapped
 * to the wave's acceptance scenarios:
 *
 *   1. A task/idea matched ONLY in its description is a REAL body match:
 *      the hit carries matchField "body" AND a snippet that really contains
 *      the query — the in-text highlight has real text to paint.
 *   2. An idea matched in BOTH title and description: matchField "title"
 *      (the heading itself contains the query) AND a real snippet from the
 *      description — both signals, nothing fabricated.
 *   3. A pause matched via reason (the title) AND nextAction: the snippet
 *      comes from the nextAction — the prose a title scan would miss.
 *   4. An attempt (a title-only family) stays honest: matchField "title",
 *      snippet null — the enum outcome is the subtitle, never duplicated.
 *   5. A transaction matched only in its category: matchField "body" with
 *      snippet null — the category is ALREADY the real subtitle.
 *   6. bodyMatchCount + suggestions are the real arithmetic of the result
 *      set: ordered desc, the «در متن» chip present, capped at 5.
 *   7. The honest empty set and absolute ownership survive unchanged.
 *   8. ASCII queries classify through the same case-fold the SQL LIKE used.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { globalSearch } from "@/modules/search/service";
import { SEARCH_BODY_CHIP_LABEL, SEARCH_SUGGESTION_CAP } from "@/lib/search-contract";

const MARKER = "هایلایت‌سنج";
let A: { id: string };
let B: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `snippet-a-${stamp}@test.local`,
      name: "Snippet User A",
      passwordHash: await hashPassword(`snippet-pass-${stamp}a1`),
    },
  });
  B = await db.user.create({
    data: {
      email: `snippet-b-${stamp}@test.local`,
      name: "Snippet User B",
      passwordHash: await hashPassword(`snippet-pass-${stamp}b1`),
    },
  });

  // The FK anchor carries NO marker — the family counts stay clean.
  const project = await db.project.create({
    data: {
      userId: A.id,
      title: "پروژهٔ آزمایشی بی‌نشانگر",
      description: "پروژهٔ واقعی برای سناریوهای موج ۸۸",
      role: "MAIN",
      status: "ACTIVE",
    },
  });
  const task1 = await db.task.create({
    data: {
      userId: A.id,
      projectId: project.id,
      title: `وظیفهٔ ${MARKER} فاز یک`,
      status: "TODO",
      estimatedMinutes: 30,
      acceptanceCriteria: "معیار پذیرش واقعی",
    },
  });

  // Idea 1 — matched in BOTH title and description → title + real snippet.
  await db.idea.create({
    data: {
      userId: A.id,
      title: `ایدهٔ ${MARKER} فروشگاهی`,
      description: `توضیح واقعی دربارهٔ ${MARKER} و بازار آن`,
      category: "فروشگاهی",
    },
  });
  // Idea 2 — matched ONLY in the description → body match + real snippet.
  await db.idea.create({
    data: {
      userId: A.id,
      title: "ایدهٔ بی‌نشانگر",
      description: `شرحی که ${MARKER} فقط در متن خود دارد`,
    },
  });
  // Idea 3 — an ASCII title for the case-fold classification scenario.
  await db.idea.create({
    data: { userId: A.id, title: "Alpha Radar Notes" },
  });

  // Pause — matched via reason (title) AND nextAction → snippet from nextAction.
  await db.pauseRecord.create({
    data: {
      userId: A.id,
      taskId: task1.id,
      projectId: project.id,
      kind: "TASK_PAUSE",
      category: "TECHNICAL",
      reason: `توقف به دلیل ${MARKER}`,
      nextAction: `ادامهٔ کار ${MARKER} پس از رفع`,
    },
  });

  // Attempt — a title-only family: the enum outcome is the subtitle.
  await db.strategyAttempt.create({
    data: {
      userId: A.id,
      taskId: task1.id,
      projectId: project.id,
      strategyTitle: `راهبرد ${MARKER} برای ورود`,
      strategyKey: `strategy-${MARKER}`,
      outcome: "FAILED",
    },
  });

  // Transaction — matched ONLY in the category: body match, no snippet
  // (the category is already the real subtitle — never duplicated).
  await db.financialTransaction.create({
    data: {
      userId: A.id,
      type: "EXPENSE",
      amount: 250000,
      occurredAt: new Date(),
      category: MARKER,
      description: "خرید ابزار آزمایشی",
    },
  });
});

describe("wave #88 — search snippets + smart suggested filters (real data)", () => {
  it("1+2. body-only and title+body ideas carry the REAL matchField and snippet", async () => {
    const res = await globalSearch(A.id, MARKER);
    expect(res.counts.idea).toBe(2);

    const titleIdea = res.results.find(
      (r) => r.type === "idea" && r.title.includes("فروشگاهی"),
    )!;
    expect(titleIdea.matchField).toBe("title");
    expect(titleIdea.snippet).not.toBeNull();
    expect(titleIdea.snippet!.includes(MARKER)).toBe(true);

    const bodyIdea = res.results.find((r) => r.type === "idea" && r.title.includes("بی‌نشانگر"))!;
    expect(bodyIdea.matchField).toBe("body");
    expect(bodyIdea.title.includes(MARKER)).toBe(false);
    expect(bodyIdea.snippet).not.toBeNull();
    expect(bodyIdea.snippet!.includes(MARKER)).toBe(true);
    expect(bodyIdea.href).toBe(`/ideas?q=${encodeURIComponent(bodyIdea.title)}`);
  });

  it("3. the pause snippet comes from nextAction — the prose a title scan misses", async () => {
    const res = await globalSearch(A.id, MARKER);
    const pause = res.results.find((r) => r.type === "pause")!;
    expect(pause.matchField).toBe("title"); // the reason IS the title
    expect(pause.title.includes(MARKER)).toBe(true);
    expect(pause.snippet).not.toBeNull();
    expect(pause.snippet!.includes(MARKER)).toBe(true);
    expect(pause.snippet!.includes("ادامهٔ کار")).toBe(true);
  });

  it("4. the attempt family stays honest — title match, enum subtitle, no snippet", async () => {
    const res = await globalSearch(A.id, MARKER);
    const attempt = res.results.find((r) => r.type === "attempt")!;
    expect(attempt.matchField).toBe("title");
    expect(attempt.subtitle).toBe("FAILED");
    expect(attempt.snippet).toBeNull();
  });

  it("5. a category-only transaction match is a body match WITHOUT a duplicated snippet", async () => {
    const res = await globalSearch(A.id, MARKER);
    const tx = res.results.find((r) => r.type === "transaction")!;
    expect(tx.title).toBe("خرید ابزار آزمایشی");
    expect(tx.subtitle).toBe(MARKER);
    expect(tx.matchField).toBe("body");
    expect(tx.snippet).toBeNull();
  });

  it("6. bodyMatchCount + suggestions are the real arithmetic — ordered desc, «در متن» present, capped", async () => {
    const res = await globalSearch(A.id, MARKER);
    // Counts: idea 2, task 1, pause 1, attempt 1, transaction 1 — the rest 0.
    expect(res.counts.idea).toBe(2);
    expect(res.counts.task).toBe(1);
    expect(res.counts.pause).toBe(1);
    expect(res.counts.attempt).toBe(1);
    expect(res.counts.transaction).toBe(1);
    for (const t of ["project", "risk", "decision", "evidence", "opportunity"] as const) {
      expect(res.counts[t]).toBe(0);
    }
    // Body-only matches: the description-only idea + the category-only transaction.
    expect(res.bodyMatchCount).toBe(2);

    // Sorted desc; the idea/body tie is stable (family inserted first).
    // [idea(2), در متن(2), task(1), attempt(1), pause(1)] — the family ties
    // keep SEARCH_TYPE_ORDER (attempt before pause) and the transaction chip
    // is honestly dropped by the cap.
    expect(res.suggestions).toHaveLength(SEARCH_SUGGESTION_CAP);
    expect(res.suggestions[0]).toEqual({
      kind: "family",
      type: "idea",
      label: "ایده‌ها",
      count: 2,
    });
    expect(res.suggestions[1]).toEqual({
      kind: "body",
      type: null,
      label: SEARCH_BODY_CHIP_LABEL,
      count: 2,
    });
    expect(res.suggestions.slice(2).map((s) => s.type)).toEqual(["task", "attempt", "pause"]);
    expect(res.suggestions.some((s) => s.type === "transaction")).toBe(false);
  });

  it("7. the honest empty set survives — zeros everywhere, no suggestions", async () => {
    const res = await globalSearch(A.id, "نعناع‌نایاب-۸۸");
    expect(res.results).toEqual([]);
    expect(res.bodyMatchCount).toBe(0);
    expect(res.suggestions).toEqual([]);
  });

  it("8. ownership stays absolute — user B sees none of user A's body matches", async () => {
    const res = await globalSearch(B.id, MARKER);
    expect(res.results).toEqual([]);
    expect(res.bodyMatchCount).toBe(0);
    expect(res.suggestions).toEqual([]);
  });

  it("9. ASCII queries classify through the same case-fold the SQL LIKE used", async () => {
    const res = await globalSearch(A.id, "alpha");
    const hit = res.results.find((r) => r.title === "Alpha Radar Notes")!;
    expect(hit.matchField).toBe("title");
    expect(hit.snippet).toBeNull();
    expect(hit.href).toBe(`/ideas?q=${encodeURIComponent("Alpha Radar Notes")}`);
  });
});
