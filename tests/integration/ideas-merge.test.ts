/**
 * Integration tests — idea merge (فاز B).
 * Real DB (LibSQL file), real service. Covers: empty-field fill, tag/link
 * union, provenance travel, archive-with-note semantics, guard rails
 * (same id / not found / cross-user / archived) and audit logging.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { mergeIdeas, findSimilarIdeas, findDuplicatePairs } from "@/modules/ideas/service";
import { buildMergePlan } from "@/modules/ideas/merge-plan";
import { ApiError } from "@/lib/api/api-error";

let userA: { id: string };
let userB: { id: string };
let counter = 0;

async function makeUser(name: string) {
  const email = `merge-${Date.now()}-${counter++}-${name}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: `User ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 120 } },
    },
  });
  return user;
}

function makeIdea(userId: string, data: Partial<{ title: string; description: string; problem: string; tags: string; researchLinks: string; fieldSources: string; status: string }>) {
  return db.idea.create({
    data: {
      userId,
      title: data.title ?? "ایده",
      description: data.description ?? "",
      problem: data.problem ?? "",
      tags: data.tags ?? "[]",
      researchLinks: data.researchLinks ?? "[]",
      fieldSources: data.fieldSources ?? "{}",
      ...(data.status ? { status: data.status } : {}),
    },
  });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
});

describe("mergeIdeas — semantics", () => {
  it("fills ONLY empty primary fields, unions tags/links, archives the absorb idea with a note", async () => {
    const primary = await makeIdea(userA.id, {
      title: "فروشگاه صنایع‌دستی آنلاین",
      description: "پلتفرم فروش صنایع‌دستی ایرانی",
      problem: "",
      tags: JSON.stringify(["فروشگاه"]),
      researchLinks: JSON.stringify([{ title: "گزارش بازار", url: "https://example.com/bazaar" }]),
      fieldSources: JSON.stringify({
        description: { tag: "USER_CONFIRMED", version: 2 },
      }),
    });
    const absorb = await makeIdea(userA.id, {
      title: "مارکت‌پلیس صنایع‌دستی",
      description: "سایت فروش دست‌سازها با کمیسیون",
      problem: "صنایع‌دستی‌سازها کانال فروش آنلاین ندارند",
      tags: JSON.stringify(["فروشگاه", "کمیسیون"]),
      researchLinks: JSON.stringify([
        { title: "گزارش بازار", url: "https://example.com/bazaar" }, // duplicate → deduped
        { title: "مطالعه رقیب", url: "https://example.com/rival" },
      ]),
      fieldSources: JSON.stringify({
        problem: { tag: "EXTRACTED", version: 1 },
      }),
    });

    const res = await mergeIdeas(userA.id, primary.id, absorb.id, "127.0.0.1");

    expect(res.fieldsTaken).toContain("problem");
    expect(res.fieldsTaken).not.toContain("description"); // primary already had one

    const p = await db.idea.findUniqueOrThrow({ where: { id: primary.id } });
    const a = await db.idea.findUniqueOrThrow({ where: { id: absorb.id } });

    // Primary: own values preserved, empty one filled, union applied.
    expect(p.description).toContain("پلتفرم فروش صنایع‌دستی ایرانی");
    expect(p.description).toContain("ادغام در");
    expect(p.problem).toBe(absorb.problem);
    const pTags: unknown = JSON.parse(p.tags);
    expect(pTags).toEqual(["فروشگاه", "کمیسیون"]);
    const pLinks: Array<{ url: string }> = JSON.parse(p.researchLinks);
    expect(pLinks.map((l) => l.url).sort()).toEqual([
      "https://example.com/bazaar",
      "https://example.com/rival",
    ]);
    // Provenance: own entry untouched, taken field inherits the source row.
    const ledger: Record<string, { tag: string; version: number }> = JSON.parse(p.fieldSources);
    expect(ledger.description).toMatchObject({ tag: "USER_CONFIRMED", version: 2 });
    expect(ledger.problem).toMatchObject({ tag: "EXTRACTED", version: 1 });

    // Absorbed: archived — never deleted — with an explicit Persian note.
    expect(a.status).toBe("ARCHIVED");
    expect(a.title).toBe("مارکت‌پلیس صنایع‌دستی");
    expect(a.description).toContain("به ایدهٔ «فروشگاه صنایع‌دستی آنلاین» ادغام شد");
    expect(a.description).toContain("حذف نشده است");

    // Audit trail.
    const audit = await db.auditLog.findFirst({
      where: { userId: userA.id, action: "idea.merged", entityId: primary.id },
    });
    expect(audit).not.toBeNull();
  });

  it("keeps the absorbed idea's score row (no data loss)", async () => {
    const primary = await makeIdea(userA.id, { title: "پادکست تخصصی" });
    const absorb = await makeIdea(userA.id, { title: "پادکست تخصصی کسب‌وکار" });
    await db.ideaScore.create({
      data: {
        ideaId: absorb.id,
        userId: userA.id,
        revenue: 60,
        problemIntensity: 55,
        technicalFeasibility: 70,
        lowCapital: 80,
        automation: 40,
        customerReach: 50,
        testSpeed: 65,
        competitiveEdge: 45,
        finalScore: 58.4,
        source: "MANUAL",
      },
    });
    await mergeIdeas(userA.id, primary.id, absorb.id);
    const score = await db.ideaScore.findUnique({ where: { ideaId: absorb.id } });
    expect(score).not.toBeNull();
    expect(score?.revenue).toBe(60);
  });

  it("findSimilarIdeas returns ≥0.2 similarity rows and respects excludeId", async () => {
    const base = await makeIdea(userA.id, { title: "اپلیکیشن یادگیری زبان انگلیسی" });
    await makeIdea(userA.id, { title: "اپلیکیشن یادگیری زبان انگلیسی برای کودکان" });
    await makeIdea(userA.id, { title: "آژانس مسافرتی قطبی" }); // unrelated
    const rows = await findSimilarIdeas(userA.id, "اپلیکیشن یادگیری زبان انگلیسی", base.id);
    expect(rows.length).toBe(1);
    expect(rows[0].title).toBe("اپلیکیشن یادگیری زبان انگلیسی برای کودکان");
    expect(rows[0].similarity).toBeGreaterThanOrEqual(0.2);
  });
});

describe("mergeIdeas — guards", () => {
  it("rejects merging an idea with itself", async () => {
    const idea = await makeIdea(userA.id, { title: "یگانه" });
    await expect(mergeIdeas(userA.id, idea.id, idea.id)).rejects.toMatchObject({
      status: 400,
      code: "IDEA_MERGE_SAME",
    } as ApiError);
  });

  it("rejects cross-user merges (isolation)", async () => {
    const aIdea = await makeIdea(userA.id, { title: "ایدهٔ کاربر A" });
    const bIdea = await makeIdea(userB.id, { title: "ایدهٔ کاربر B" });
    await expect(mergeIdeas(userB.id, aIdea.id, bIdea.id)).rejects.toMatchObject({
      status: 404,
      code: "IDEA_NOT_FOUND",
    } as ApiError);
    await expect(mergeIdeas(userA.id, aIdea.id, bIdea.id)).rejects.toMatchObject({
      status: 404,
      code: "IDEA_NOT_FOUND",
    } as ApiError);
    // Nothing changed.
    const stillB = await db.idea.findUniqueOrThrow({ where: { id: bIdea.id } });
    expect(stillB.status).toBe("BACKLOG");
  });

  it("rejects merging with an archived idea", async () => {
    const active = await makeIdea(userA.id, { title: "فعال" });
    const archived = await makeIdea(userA.id, { title: "آرشیو", status: "ARCHIVED" });
    await expect(mergeIdeas(userA.id, active.id, archived.id)).rejects.toMatchObject({
      status: 409,
      code: "IDEA_MERGE_STATUS",
    } as ApiError);
    await expect(mergeIdeas(userA.id, archived.id, active.id)).rejects.toMatchObject({
      status: 409,
      code: "IDEA_MERGE_STATUS",
    } as ApiError);
  });

  it("rejects merge with a missing idea", async () => {
    const idea = await makeIdea(userA.id, { title: "تنها" });
    await expect(mergeIdeas(userA.id, idea.id, "does-not-exist")).rejects.toMatchObject({
      status: 404,
      code: "IDEA_NOT_FOUND",
    } as ApiError);
  });
});

describe("merge plan = execution contract + duplicate scanner", () => {
  it("the executed merge applies exactly what buildMergePlan showed (no drift)", async () => {
    const primary = await makeIdea(userA.id, {
      title: "کافه مطالعه مشترک",
      description: "",
      tags: JSON.stringify(["کافه"]),
      researchLinks: JSON.stringify([{ title: "گزارش", url: "https://example.com/market" }]),
    });
    const absorb = await makeIdea(userA.id, {
      title: "کتاب‌خانه اشتراکی",
      description: "فضای مطالعه با عضویت ماهانه",
      problem: "دانشجویان محیط مطالعه ساکت ندارند",
      tags: JSON.stringify(["کافه", "مطالعه"]),
      researchLinks: JSON.stringify([{ title: "گزارش", url: "https://example.com/market" }]),
      fieldSources: JSON.stringify({ problem: { tag: "EXTRACTED", version: 1 } }),
    });

    const plan = buildMergePlan(primary, absorb, false);
    expect(plan.fieldsTaken.map((f) => f.field).sort()).toEqual(["description", "problem"]);
    expect(plan.tagsToAdd).toEqual(["مطالعه"]);
    expect(plan.linksToAddCount).toBe(0);

    const res = await mergeIdeas(userA.id, primary.id, absorb.id, "127.0.0.1");
    expect([...res.fieldsTaken].sort()).toEqual([...plan.fieldsTaken.map((f) => f.field)].sort());

    const p = await db.idea.findUniqueOrThrow({ where: { id: primary.id } });
    // The exact previewed note is what landed in the description.
    expect(p.description).toContain(plan.notePreview);
    // Provenance travelled exactly as previewed semantics promise.
    const ledger: Record<string, { tag: string; version: number }> = JSON.parse(p.fieldSources);
    expect(ledger.problem).toMatchObject({ tag: "EXTRACTED", version: 1 });
  });

  it("findDuplicatePairs surfaces the real pair (older first), ignores archived and unrelated", async () => {
    const older = await makeIdea(userA.id, { title: "اپلیکیشن رزرو زمین تنیس" });
    const newer = await makeIdea(userA.id, { title: "اپلیکیشن رزرو زمین تنیس آنلاین" });
    // Deterministic order: `older` really is the earlier record.
    await db.idea.update({ where: { id: older.id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    const unrelated = await makeIdea(userA.id, { title: "تولید صنایع چوبی دست‌ساز" });
    const archived = await makeIdea(userA.id, {
      title: "اپلیکیشن رزرو زمین تنیس حرفه‌ای",
      status: "ARCHIVED",
    });

    const pairs = await findDuplicatePairs(userA.id);
    const found = pairs.find((p) => p.bId === newer.id);
    expect(found).toBeDefined();
    expect(found?.aId).toBe(older.id); // older idea is the default primary
    expect(found?.similarity).toBeGreaterThanOrEqual(0.3);
    expect(pairs.some((p) => p.aId === archived.id || p.bId === archived.id)).toBe(false);
    expect(pairs.some((p) => p.aId === unrelated.id || p.bId === unrelated.id)).toBe(false);
  });
});
