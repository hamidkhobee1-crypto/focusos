/**
 * Integration — wave #85: «ارز را ریال نگذار تومان باشد». The Iranian
 * currency unit of the whole product is TOMAN (تومان), never Rial. The
 * contract under test:
 *
 *  1. the SHIPPED migration file's own UPDATE statements convert every
 *     legacy IRR row value-preservingly (÷10, nearest Toman): the settings
 *     preference row (currency + budgetCap + persistenceCostBudget), the
 *     transaction ledger, and StrategyAttempt.costSpent ONLY for owners
 *     whose settings were IRR — USD/EUR preference rows and their amounts
 *     stay byte-identical;
 *  2. the statement ORDER is pinned: costSpent converts WHILE the settings
 *     row still says IRR (the ledger cost carries no currency column — its
 *     unit follows the owner's settings);
 *  3. the schema defaults are TOMAN — a fresh settings row and a fresh
 *     transaction row are Toman without any explicit currency;
 *  4. the display layer never offers or hardcodes Rial again: the picker is
 *     TOMAN/USD/EUR, the finance page labels the ledger unit TOMAN, every
 *     settings-currency fallback is TOMAN, the factory reset lands on
 *     TOMAN, the profile budget label renders the SELECTED unit, the AI
 *     prompt states the unit in Toman and the sample workspace seeds TOMAN;
 *  5. the label map stays honest: TOMAN → تومان, legacy IRR → ریال kept as
 *     a display fallback only, USD/EUR unchanged.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { currencyLabel } from "@/components/shared/format";

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const MIGRATION = path.join(
  PROJECT_ROOT,
  "prisma/migrations/20261218101500_currency_toman/migration.sql",
);

function source(rel: string): string {
  return readFileSync(path.join(PROJECT_ROOT, rel), "utf8");
}

/** Extracts the migration's UPDATE statements (comments stripped) in file order. */
function migrationUpdates(): string[] {
  const sql = readFileSync(MIGRATION, "utf8");
  // Comments are stripped BEFORE splitting on ";" — the honest comment block
  // itself contains semicolons (e.g. «(IRR); Toman is») and must never split
  // a statement.
  const withoutComments = sql
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n");
  return withoutComments
    .split(";")
    .map((s) => s.trim())
    .filter((s) => /^UPDATE\b/i.test(s));
}

let A: { id: string };
let C: { id: string };

beforeAll(async () => {
  const stamp = Date.now();
  const passwordHash = "not-a-real-hash-only-for-fk";
  // A — a legacy Rial owner: settings currency IRR with minor-unit amounts.
  A = await db.user.create({
    data: {
      email: `toman-a-${stamp}@test.local`,
      name: "Rial Legacy A",
      passwordHash,
      settings: {
        create: {
          currency: "IRR",
          budgetCap: 5_000_007,
          persistenceCostBudget: 1_000_003,
        },
      },
    },
  });
  // C — a USD-preference owner: NOTHING about their amounts may change.
  C = await db.user.create({
    data: {
      email: `toman-c-${stamp}@test.local`,
      name: "USD Owner C",
      passwordHash,
      settings: {
        create: {
          currency: "USD",
          budgetCap: 2_500,
          persistenceCostBudget: 400,
        },
      },
    },
  });
  const aProject = await db.project.create({
    data: { userId: A.id, title: "پروژهٔ A", role: "MAIN", status: "ACTIVE" },
  });
  const aTask = await db.task.create({
    data: { userId: A.id, projectId: aProject.id, title: "وظیفهٔ A", priority: "MEDIUM", status: "TODO" },
  });
  const cProject = await db.project.create({
    data: { userId: C.id, title: "پروژهٔ C", role: "MAIN", status: "ACTIVE" },
  });
  const cTask = await db.task.create({
    data: { userId: C.id, projectId: cProject.id, title: "وظیفهٔ C", priority: "MEDIUM", status: "TODO" },
  });
  // Legacy ledger: exact multiple, rounding case, and one untouched USD row.
  await db.financialTransaction.create({
    data: { userId: A.id, type: "EXPENSE", kind: "ACTUAL", amount: 1_200_000, currency: "IRR", occurredAt: new Date(), source: "" },
  });
  await db.financialTransaction.create({
    data: { userId: A.id, type: "INCOME", kind: "ACTUAL", amount: 1_234_567, currency: "IRR", occurredAt: new Date(), source: "" },
  });
  await db.financialTransaction.create({
    data: { userId: A.id, type: "INCOME", kind: "ACTUAL", amount: 100, currency: "USD", occurredAt: new Date(), source: "" },
  });
  // Attempt costs: an exact multiple for A (IRR owner) and for C (USD owner).
  await db.strategyAttempt.create({
    data: {
      userId: A.id, taskId: aTask.id, projectId: aProject.id,
      strategyTitle: "تماس با تأمین‌گران", strategyKey: "تماس با تأمین‌گران",
      costSpent: 500_000,
    },
  });
  await db.strategyAttempt.create({
    data: {
      userId: C.id, taskId: cTask.id, projectId: cProject.id,
      strategyTitle: "کمپین ایمیل", strategyKey: "کمپین ایمیل",
      costSpent: 90,
    },
  });
});

describe("wave #85 — the shipped migration converts Rial to Toman honestly", () => {
  it("carries exactly the three UPDATE statements in the pinned order", () => {
    const updates = migrationUpdates();
    expect(updates.length).toBe(3);
    expect(updates[0]).toContain('"StrategyAttempt"'); // costSpent FIRST — while settings still say IRR
    expect(updates[1]).toContain('"UserSettings"');    // preference + minor-unit amounts
    expect(updates[2]).toContain('"FinancialTransaction"'); // the ledger
  });

  it("converts the legacy IRR owner value-preservingly (÷10, nearest Toman)", async () => {
    const updates = migrationUpdates();
    for (const stmt of updates) {
      const affected = await db.$executeRawUnsafe(stmt);
      expect(affected).toBeGreaterThan(0);
    }

    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(settings.currency).toBe("TOMAN");
    expect(settings.budgetCap).toBe(500_001); // (5_000_007 + 5) / 10 — nearest Toman
    expect(settings.persistenceCostBudget).toBe(100_000); // (1_000_003 + 5) / 10

    const txs = await db.financialTransaction.findMany({ where: { userId: A.id } });
    const byAmount = new Map(txs.map((t) => [t.amount, t.currency]));
    expect(byAmount.get(120_000)).toBe("TOMAN"); // exact multiple: 1_200_000 Rial
    expect(byAmount.get(123_457)).toBe("TOMAN"); // rounding case: 1_234_567 Rial → nearest Toman
    expect(byAmount.get(100)).toBe("USD"); // foreign rows untouched

    const attempt = await db.strategyAttempt.findFirstOrThrow({ where: { userId: A.id } });
    expect(attempt.costSpent).toBe(50_000); // 500_000 Rial → 50_000 Toman
  });

  it("leaves the USD-preference owner byte-identical", async () => {
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: C.id } });
    expect(settings.currency).toBe("USD");
    expect(settings.budgetCap).toBe(2_500);
    expect(settings.persistenceCostBudget).toBe(400);
    const attempt = await db.strategyAttempt.findFirstOrThrow({ where: { userId: C.id } });
    expect(attempt.costSpent).toBe(90);
  });

  it("the conversion is idempotent — rerunning the statements changes nothing", async () => {
    const before = await db.financialTransaction.findMany({ where: { userId: A.id } });
    for (const stmt of migrationUpdates()) await db.$executeRawUnsafe(stmt);
    const after = await db.financialTransaction.findMany({ where: { userId: A.id } });
    expect(after.length).toBe(before.length);
    expect(new Set(after.map((t) => `${t.amount}:${t.currency}`))).toEqual(
      new Set(before.map((t) => `${t.amount}:${t.currency}`)),
    );
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    expect(settings.budgetCap).toBe(500_001); // NOT 50_000 — no double ÷10
  });
});

describe("wave #85 — fresh rows are Toman by schema default", () => {
  it("a new settings row and a new transaction default to TOMAN", async () => {
    const stamp = Date.now();
    const D = await db.user.create({
      data: {
        email: `toman-d-${stamp}@test.local`,
        name: "Fresh User D",
        passwordHash: "not-a-real-hash-only-for-fk",
        settings: { create: {} },
      },
    });
    const settings = await db.userSettings.findUniqueOrThrow({ where: { userId: D.id } });
    expect(settings.currency).toBe("TOMAN");
    const tx = await db.financialTransaction.create({
      data: { userId: D.id, type: "EXPENSE", kind: "ACTUAL", amount: 250_000, occurredAt: new Date(), source: "" },
    });
    expect(tx.currency).toBe("TOMAN");
  });
});

describe("wave #85 — the display layer never offers or hardcodes Rial", () => {
  it("the settings picker is TOMAN/USD/EUR and the budget unit is the selected currency", () => {
    const page = source("src/app/(dashboard)/settings/sections/settings-main.tsx");
    expect(page).toContain('const CURRENCIES = ["TOMAN", "USD", "EUR"] as const;');
    expect(page).toContain("سقف سرمایه ({currencyLabel(currency)})");
    expect(page).not.toContain('"IRR"');
  });

  it("the finance page labels the ledger unit TOMAN", () => {
    const page = source("src/app/(dashboard)/finance/sections/finance-section.tsx");
    expect(page).toContain('const currency = "TOMAN";');
    expect(page).toContain("مبلغ (تومان)");
    expect(page).toContain("مبلغ به تومان و به‌صورت عدد صحیح ثبت می‌شود");
  });

  it("every settings-currency fallback is TOMAN — dashboard, projects, reports, insight", () => {
    for (const rel of [
      "src/app/(dashboard)/dashboard/page.tsx",
      "src/app/(dashboard)/projects/[id]/page.tsx",
      "src/app/(dashboard)/reports/sections/reports-section.tsx",
    ]) {
      expect(source(rel)).toContain('settings?.currency ?? "TOMAN"');
    }
    const insight = source("src/app/api/ai/insight/route.ts");
    expect(insight.match(/\?\? "TOMAN"/g)?.length).toBe(2);
    expect(insight).not.toContain('"IRR"');
  });

  it("the factory reset lands on TOMAN and the schema defaults are TOMAN", () => {
    expect(source("src/app/api/settings/factory-reset/route.ts")).toContain('currency: "TOMAN"');
    const schema = source("prisma/schema.prisma");
    expect(schema.match(/@default\("TOMAN"\)/g)?.length).toBe(2);
    expect(schema).not.toContain('@default("IRR")');
  });

  it("the AI prompt and the sample workspace state the unit in Toman", () => {
    expect(source("src/lib/ai/insight.ts")).toContain("(تومان)");
    const demo = source("src/modules/demo/service.ts");
    expect(demo).toContain('currency: "TOMAN"');
    expect(demo).toContain("۳۰ میلیون تومان");
    expect(demo).not.toContain("ریال");
  });

  it("the voice guide speaks Toman", () => {
    const transcripts = source("src/lib/voice-guide-transcripts.ts");
    expect(transcripts).toContain("مبلغ به تومان و به‌صورت عدد صحیح نوشته می‌شود");
    expect(transcripts).not.toContain("ریال");
  });

  it("the label map is honest — TOMAN تومان, legacy IRR kept as fallback only", () => {
    expect(currencyLabel("TOMAN")).toBe("تومان");
    expect(currencyLabel("IRR")).toBe("ریال"); // display fallback, never offered
    expect(currencyLabel("USD")).toBe("دلار");
    expect(currencyLabel("EUR")).toBe("یورو");
  });
});
