/**
 * Integration — wave #87: «جست‌وجوی سراسری واقعی» — the global search
 * service against the REAL database, mapped to the wave's acceptance
 * scenarios:
 *
 *   1. ONE marker surfaces the owner's REAL rows across all ten families,
 *      each with its EXACT real deep link (the wave-#86 merged-tab URLs;
 *      ideas keep their real ?q= filter, projects deep-link to the real
 *      detail page — never the bare list).
 *   2. Ownership is absolute: user B's search returns ZERO of user A's
 *      rows (every query is userId-scoped).
 *   3. An unknown term is an HONEST empty set — never a guess.
 *   4. The per-family cap holds (7 matching tasks → exactly 5 returned).
 *   5. Persian substring matching works in the MIDDLE of real titles.
 *   6. Subtitles are REAL fields only (idea category, attempt outcome,
 *      transaction category) — a missing field is null, never fabricated.
 *   7. A match in a NON-title text field (task description, decision
 *      reason, evidence content, transaction description) is found AND
 *      rendered — this is exactly why the palette disables cmdk's own
 *      client-side value filter (pinned in the unit contract test).
 *   8. Route source pins: auth gate + rate limit + the q floor of 2.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { globalSearch } from "@/modules/search/service";
import { SEARCH_FAMILY_CAP } from "@/lib/search-contract";

const ROOT = resolve(__dirname, "../..");

const MARKER = "کپسول‌نگار";
let A: { id: string };
let B: { id: string };
let projectA: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  A = await db.user.create({
    data: {
      email: `search-a-${stamp}@test.local`,
      name: "Search User A",
      passwordHash: await hashPassword(`search-pass-${stamp}a1`),
    },
  });
  B = await db.user.create({
    data: {
      email: `search-b-${stamp}@test.local`,
      name: "Search User B",
      passwordHash: await hashPassword(`search-pass-${stamp}b1`),
    },
  });

  projectA = await db.project.create({
    data: {
      userId: A.id,
      title: `پروژهٔ ${MARKER} آزمایشی`,
      description: "پروژهٔ واقعی کاربر A برای دود جست‌وجو",
      role: "MAIN",
      status: "ACTIVE",
    },
  });

  // Ideas: one match in the TITLE (with a real category), one ONLY in the
  // description (proves non-title text fields are found and rendered).
  await db.idea.create({
    data: { userId: A.id, title: `${MARKER} — فروشگاه ساز`, category: "فروشگاهی" },
  });
  await db.idea.create({
    data: { userId: A.id, title: "ایدهٔ بدون نشانگر", description: `توضیحی که ${MARKER} دارد` },
  });

  // Tasks: two matches — one in the title, one ONLY in the description.
  await db.task.create({
    data: {
      userId: A.id,
      projectId: projectA.id,
      title: `وظیفهٔ ${MARKER} فاز یک`,
      status: "TODO",
      estimatedMinutes: 30,
      acceptanceCriteria: "معیار پذیرش واقعی",
    },
  });
  await db.task.create({
    data: {
      userId: A.id,
      projectId: projectA.id,
      title: "وظیفهٔ بی‌نشانگر",
      description: `شرحی که ${MARKER} در دل خود دارد`,
      status: "TODO",
      estimatedMinutes: 15,
      acceptanceCriteria: "معیار پذیرش واقعی",
    },
  });

  await db.risk.create({
    data: { userId: A.id, title: `ریسک ${MARKER} بازار` },
  });
  await db.decision.create({
    data: { userId: A.id, title: "تصمیم بی‌نشانگر", reason: `دلیلش ${MARKER} بود` },
  });
  await db.evidence.create({
    data: { userId: A.id, title: "مدرک بی‌نشانگر", content: `متن مدرک با ${MARKER}` },
  });
  await db.strategyAttempt.create({
    data: {
      userId: A.id,
      taskId: (await db.task.findFirstOrThrow({ where: { userId: A.id, title: { contains: MARKER } } })).id,
      projectId: projectA.id,
      strategyTitle: `راهبرد ${MARKER} برای ورود به بازار`,
      strategyKey: `strategy-${MARKER}`,
      outcome: "FAILED",
    },
  });
  await db.pauseRecord.create({
    data: {
      userId: A.id,
      taskId: (await db.task.findFirstOrThrow({ where: { userId: A.id, title: { contains: MARKER } } })).id,
      projectId: projectA.id,
      kind: "TASK_PAUSE",
      category: "TECHNICAL",
      reason: `توقف به دلیل ${MARKER}`,
      nextAction: "ادامه پس از رفع",
    },
  });
  await db.opportunity.create({
    data: { userId: A.id, title: `فرصت ${MARKER} همکاری` },
  });
  await db.financialTransaction.create({
    data: {
      userId: A.id,
      type: "EXPENSE",
      amount: 250000,
      occurredAt: new Date(),
      category: "تبلیغات",
      description: `هزینهٔ ${MARKER} برای کمپین`,
    },
  });

  // A second user with OVERLAPPING data (same marker) — ownership proof.
  await db.idea.create({
    data: { userId: B.id, title: `${MARKER} کاربر B` },
  });
});

describe("wave #87 — global search (real data, real deep links)", () => {
  it("1. one marker surfaces real rows across ALL ten families with exact hrefs", async () => {
    const res = await globalSearch(A.id, MARKER);
    const byType = (t: string) => res.results.filter((r) => r.type === t);

    expect(res.counts.idea).toBe(2);
    expect(res.counts.project).toBe(1);
    expect(res.counts.task).toBe(2);
    expect(res.counts.risk).toBe(1);
    expect(res.counts.decision).toBe(1);
    expect(res.counts.evidence).toBe(1);
    expect(res.counts.attempt).toBe(1);
    expect(res.counts.pause).toBe(1);
    expect(res.counts.opportunity).toBe(1);
    expect(res.counts.transaction).toBe(1);

    // Ideas keep their real ?q= filter deep link (the ideas page consumes it).
    const ideaHit = byType("idea").find((h) => h.title.includes("فروشگاه"))!;
    expect(ideaHit.href).toBe(`/ideas?q=${encodeURIComponent(`${MARKER} — فروشگاه ساز`)}`);
    // Projects deep-link to the REAL detail page — never the bare list.
    expect(byType("project")[0].href).toBe(`/projects/${projectA.id}`);
    expect(byType("task")[0].href).toBe("/tasks");
    expect(byType("risk")[0].href).toBe("/risks");
    expect(byType("decision")[0].href).toBe("/risks?tab=decisions");
    expect(byType("evidence")[0].href).toBe("/risks?tab=evidence");
    expect(byType("attempt")[0].href).toBe("/adaptive");
    expect(byType("pause")[0].href).toBe("/adaptive?tab=pauses");
    expect(byType("opportunity")[0].href).toBe("/finance?tab=opportunities");
    expect(byType("transaction")[0].href).toBe("/finance");
  });

  it("2. ownership is absolute — user B sees none of user A's rows via their own ledger", async () => {
    const res = await globalSearch(B.id, MARKER);
    // B has its own matching idea — exactly one hit, nothing of A's.
    expect(res.counts.idea).toBe(1);
    expect(res.results.every((r) => r.type === "idea")).toBe(true);
    for (const t of ["project", "task", "risk", "decision", "evidence", "attempt", "pause", "opportunity", "transaction"] as const) {
      expect(res.counts[t]).toBe(0);
    }
  });

  it("3. an unknown term is an honest empty set", async () => {
    const res = await globalSearch(A.id, "نعناع‌نایاب‌ناموجود-۹۹");
    expect(res.results).toEqual([]);
    for (const t of ["idea", "project", "task", "risk", "decision", "evidence", "attempt", "pause", "opportunity", "transaction"] as const) {
      expect(res.counts[t]).toBe(0);
    }
  });

  it("4. the per-family cap holds — 7 matching tasks return exactly the cap", async () => {
    const stamp = Date.now();
    // A fully INDEPENDENT marker (no overlap with MARKER) so the cap test
    // never pollutes the other scenarios' result windows.
    const capMarker = `سقف‌سنج-${stamp}`;
    const tasks = Array.from({ length: 7 }, (_, i) => ({
      userId: A.id,
      projectId: projectA.id,
      title: `وظیفهٔ ${capMarker} شمارهٔ ${i + 1}`,
      status: "TODO",
      estimatedMinutes: 10,
      acceptanceCriteria: "معیار پذیرش واقعی",
    }));
    await db.task.createMany({ data: tasks });
    const res = await globalSearch(A.id, capMarker);
    expect(res.counts.task).toBe(SEARCH_FAMILY_CAP);
    expect(res.results.filter((r) => r.type === "task")).toHaveLength(SEARCH_FAMILY_CAP);
  });

  it("5. Persian substring matching works in the MIDDLE of real titles", async () => {
    const res = await globalSearch(A.id, MARKER);
    const projectHit = res.results.find((r) => r.type === "project")!;
    expect(projectHit.title).toBe(`پروژهٔ ${MARKER} آزمایشی`);
    expect(projectHit.title.includes(MARKER)).toBe(true);
  });

  it("6. subtitles are REAL fields only — missing stays null, never fabricated", async () => {
    const res = await globalSearch(A.id, MARKER);
    const ideaWithCategory = res.results.find(
      (r) => r.type === "idea" && r.title.includes("فروشگاه"),
    )!;
    expect(ideaWithCategory.subtitle).toBe("فروشگاهی");
    const ideaWithoutCategory = res.results.find(
      (r) => r.type === "idea" && r.title.includes("بدون نشانگر"),
    )!;
    expect(ideaWithoutCategory.subtitle).toBeNull();
    const attempt = res.results.find((r) => r.type === "attempt")!;
    expect(attempt.subtitle).toBe("FAILED");
    const project = res.results.find((r) => r.type === "project")!;
    expect(project.subtitle).toBeNull();
  });

  it("7. non-title text fields are found AND carried (description/reason/content)", async () => {
    const res = await globalSearch(A.id, MARKER);
    // Idea matched ONLY via description — still returned with its real title.
    const descIdea = res.results.find((r) => r.type === "idea" && r.title.includes("بدون نشانگر"));
    expect(descIdea).toBeDefined();
    // Task matched ONLY via description.
    const descTask = res.results.find((r) => r.type === "task" && r.title.includes("بی‌نشانگر"));
    expect(descTask).toBeDefined();
    expect(descTask!.href).toBe("/tasks");
    // Decision matched via reason, evidence via content.
    expect(res.results.find((r) => r.type === "decision")!.title).toBe("تصمیم بی‌نشانگر");
    expect(res.results.find((r) => r.type === "evidence")!.title).toBe("مدرک بی‌نشانگر");
    // Transaction: description is the title, category the real subtitle.
    const tx = res.results.find((r) => r.type === "transaction")!;
    expect(tx.title).toBe(`هزینهٔ ${MARKER} برای کمپین`);
    expect(tx.subtitle).toBe("تبلیغات");
  });

  it("8. route source pins — auth gate, rate limit, and the q floor of 2", () => {
    const route = readFileSync(resolve(ROOT, "src/app/api/search/route.ts"), "utf8");
    expect(route).toContain("auth: true");
    expect(route).toContain('key: "search"');
    expect(route).toContain("min(SEARCH_MIN_QUERY");
    expect(route).toContain("max(120)");
    // The palette really consumes the endpoint and renders the server hrefs.
    const palette = readFileSync(resolve(ROOT, "src/components/shared/command-palette.tsx"), "utf8");
    expect(palette).toContain("/api/search");
    expect(palette).toContain("go(hit.href)");
    expect(palette).toContain("shouldFilter={false}");
    // The project deep-link FIX: the palette never sends every project to the bare list anymore.
    expect(palette).toContain("go(`/projects/${p.id}`)");
    // Wave 0.41.0 refines this pin (not silently): the ONLY go("/projects")
    // left in the file is the count-disclosure item (project-full-list-
    // disclosure), rendered only when the seed list actually cuts.
    expect(palette.split('onSelect={() => go("/projects")}').length - 1).toBe(1);
    const bareIdx = palette.indexOf('onSelect={() => go("/projects")}');
    expect(palette.slice(Math.max(0, bareIdx - 600), bareIdx)).toContain("project-full-list-disclosure");
  });
});
