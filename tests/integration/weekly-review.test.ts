/**
 * Integration tests — weekly review (upsert semantics + ownership) and
 * decision memory surfacing in the report, plus the provenance→evidence glue.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { buildReport } from "@/modules/reports/summary";
import { computeEvidenceScore, computeIndependentScores, computeFinalScore } from "@/modules/scoring/engine";
import {
  composeFieldSources,
  countConfirmedFields,
  parseFieldSources,
  serializeFieldSources,
} from "@/lib/provenance";

let userA: { id: string; email: string };
let userB: { id: string; email: string };
let emailCounter = 1000;

async function makeUser(name: string) {
  const email = `test-weekly-${Date.now()}-${emailCounter++}-${name}@focusos.local`;
  const user = await db.user.create({
    data: {
      email,
      name: `User ${name}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
    include: { settings: true },
  });
  return user;
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
});

describe("weekly review — upsert semantics + ownership", () => {
  it("creates a review, replaces the same week on re-save, keeps other weeks", async () => {
    const created = await db.weeklyReview.upsert({
      where: { userId_weekStart: { userId: userA.id, weekStart: "2026-11-23" } },
      create: {
        userId: userA.id,
        weekStart: "2026-11-23",
        builtWhat: "لندینگ اولیه",
        hypothesesConfirmed: "۱ فرضیه تأیید شد",
        timeSpentMinutes: 320,
        nextKeyAction: "تماس با ۳ مشتری",
      },
      update: {},
    });
    expect(created.builtWhat).toBe("لندینگ اولیه");

    // Same week re-save = full replace (explicit user action).
    const rewritten = await db.weeklyReview.upsert({
      where: { userId_weekStart: { userId: userA.id, weekStart: "2026-11-23" } },
      create: { userId: userA.id, weekStart: "2026-11-23" },
      update: {
        builtWhat: "لندینگ + صفحه پرداخت",
        timeSpentMinutes: 400,
        hypothesesRejected: "فرضیه قیمت بالاتر رد شد",
      },
    });
    expect(rewritten.builtWhat).toBe("لندینگ + صفحه پرداخت");
    expect(rewritten.timeSpentMinutes).toBe(400);
    expect(rewritten.hypothesesRejected).toContain("رد شد");
    // At the raw DB level upsert is a PARTIAL update (unmentioned fields stay).
    // The API route always sends every field, so through /api/weekly-review a
    // re-save of the same week IS a full replace — tested at the API contract.
    expect(rewritten.hypothesesConfirmed).toBe("۱ فرضیه تأیید شد");

    const mine = await db.weeklyReview.findMany({
      where: { userId: userA.id },
      orderBy: { weekStart: "desc" },
    });
    expect(mine).toHaveLength(1);

    // A different week is a separate record — no history rewrite.
    await db.weeklyReview.create({
      data: { userId: userA.id, weekStart: "2026-11-30", builtWhat: "هفته بعد" },
    });
    expect(await db.weeklyReview.count({ where: { userId: userA.id } })).toBe(2);
  });

  it("isolates reviews per user (user B never sees or overwrites user A)", async () => {
    const b = await db.weeklyReview.upsert({
      where: { userId_weekStart: { userId: userB.id, weekStart: "2026-11-23" } },
      create: { userId: userB.id, weekStart: "2026-11-23", builtWhat: "مرور کاربر B" },
      update: {},
    });
    expect(b.userId).toBe(userB.id);
    expect(b.builtWhat).toBe("مرور کاربر B");

    const aWeek = await db.weeklyReview.findUniqueOrThrow({
      where: { userId_weekStart: { userId: userA.id, weekStart: "2026-11-23" } },
    });
    expect(aWeek.builtWhat).toBe("لندینگ + صفحه پرداخت"); // untouched by B's write
    const bList = await db.weeklyReview.findMany({ where: { userId: userB.id } });
    expect(bList.map((r) => r.weekStart)).toEqual(["2026-11-23"]);
  });
});

describe("report — decision memory block", () => {
  it("surfaces open count and latest evaluated decisions with prediction vs reality", async () => {
    await db.decision.create({
      data: {
        userId: userA.id,
        kind: "EXIT",
        title: "خروج از ایده فروشگاه کیف",
        expectedOutcome: "کاهش هزینه تا پایان ماه",
        actualOutcome: "هزینه‌ها ۴۰٪ کم شد",
        status: "EVALUATED",
        evaluateAt: new Date(),
      },
    });
    await db.decision.create({
      data: { userId: userA.id, kind: "GENERAL", title: "تصمیم باز نمونه", status: "OPEN" },
    });

    const report = await buildReport(userA.id);
    expect(report.decisionMemory).toBeDefined();
    expect(report.decisionMemory!.openCount).toBe(1);
    const evaluated = report.decisionMemory!.latestEvaluated;
    expect(evaluated).toHaveLength(1);
    expect(evaluated[0]!.title).toBe("خروج از ایده فروشگاه کیف");
    expect(evaluated[0]!.expectedOutcome).toContain("کاهش هزینه");
    expect(evaluated[0]!.actualOutcome).toContain("۴۰٪");
  });

  it("user B sees an empty decision memory (ownership isolation)", async () => {
    const report = await buildReport(userB.id);
    expect(report.decisionMemory!.openCount).toBe(0);
    expect(report.decisionMemory!.latestEvaluated).toHaveLength(0);
  });
});

describe("provenance → evidence score glue", () => {
  it("user-confirmed fields raise the evidence score and keep scores independent", async () => {
    const ledger = composeFieldSources({
      intakeSource: "AI_INTAKE",
      confirmedFields: ["problem", "targetCustomer", "revenueModel"],
    });
    const confirmed = countConfirmedFields(parseFieldSources(serializeFieldSources(ledger)));
    expect(confirmed).toBe(3);

    const ctx = {
      researchLinkCount: 1,
      experimentResult: "NONE" as const,
      evidenceCount: 0,
      confirmedFieldCount: confirmed,
      source: "MANUAL",
    };
    const withConfidence = computeEvidenceScore(ctx);
    const withoutConfidence = computeEvidenceScore({ ...ctx, confirmedFieldCount: 0 });
    expect(withConfidence).toBeGreaterThan(withoutConfidence);

    // Independent scores never collapse into one number.
    const scores = {
      revenue: 80,
      problemIntensity: 70,
      technicalFeasibility: 50,
      lowCapital: 60,
      automation: 40,
      customerReach: 55,
      testSpeed: 65,
      competitiveEdge: 45,
    };
    const final = computeFinalScore(scores);
    const independent = computeIndependentScores(scores, ctx);
    expect(independent.attractiveness).not.toBe(independent.profileFit);
    expect(independent.evidence).toBe(withConfidence);
    expect(final.finalScore).toBeGreaterThan(0);
  });
});
