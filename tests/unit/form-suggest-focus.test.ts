/**
 * Unit — wave #78: «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد».
 * The focus session's end-form (نتیجهٔ جلسه + یادداشت‌ها) joins the
 * SmartFillButton family as kind "focus-session" — the honest DNA intact:
 * the prompt sees ONLY the real session facts (task title + real
 * durations), can never claim an outcome it does not know, the draft is
 * a starting point with every field editable, and without an active
 * session the route answers an honest 409 (same code as the stop endpoint).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  FORM_SUGGEST_KINDS,
  FORM_SUGGEST_SCHEMAS,
  buildFormSuggestMessages,
  focusSessionSuggestSchema,
} from "@/lib/ai/form-suggest";

const ROOT = resolve(__dirname, "../..");

describe("focus-session smart fill (wave #78)", () => {
  it("joins FORM_SUGGEST_KINDS (17 kinds — wave #84 added the project form)", () => {
    expect(FORM_SUGGEST_KINDS).toHaveLength(17);
    expect(FORM_SUGGEST_KINDS).toContain("focus-session");
  });

  it("the schema matches the focus-stop envelope (result required 2..2000, notes optional)", () => {
    const ok = focusSessionSuggestSchema.safeParse({
      result: "روی صفحهٔ فروش فروشگاه کار شد — ۲۵ دقیقه از برنامه جلو رفتیم.",
      notes: "",
    });
    expect(ok.success).toBe(true);
    expect(focusSessionSuggestSchema.safeParse({ result: "ک" }).success).toBe(false);
    expect(focusSessionSuggestSchema.safeParse({ result: "x".repeat(2001) }).success).toBe(false);
    // notes optional, result required
    expect(focusSessionSuggestSchema.safeParse({}).success).toBe(false);
    const defaulted = focusSessionSuggestSchema.safeParse({ result: "وظیفه ادامه یافت" });
    expect(defaulted.success).toBe(true);
    if (defaulted.success) expect(defaulted.data.notes).toBe("");
  });

  it("the prompt grounds itself in the REAL session facts and forbids invented outcomes", () => {
    const messages = buildFormSuggestMessages("focus-session", {
      focusSession: { taskTitle: "تماس با سه صنعتگر", plannedMinutes: 25, elapsedMinutes: 31 },
    });
    const user = messages[1].content;
    expect(user).toContain("جلسهٔ تمرکز فعال");
    expect(user).toContain("تماس با سه صنعتگر");
    expect(user).toContain("31");
    expect(user).toContain("25");
    const system = messages[0].content;
    // The honesty contract, verbatim in the guide: no invented outcomes.
    expect(system).toContain("هیچ نتیجه، موفقیت یا مانعی که در داده نیست را ادعا نکن");
    // And the JSON contract the model must fill.
    expect(system).toContain('"result"');
    expect(system).toContain('"notes"');
  });

  it("with no session facts the data message stays honestly empty (no invention)", () => {
    const messages = buildFormSuggestMessages("focus-session", {});
    expect(messages[1].content).toContain("(هیچ داده‌ای ثبت نشده)");
  });

  it("the schema registry carries the focus-session kind", () => {
    expect(FORM_SUGGEST_SCHEMAS["focus-session"]).toBe(focusSessionSuggestSchema);
  });

  it("the route grounds the draft in currentFocus and answers honest 409 without a session (source pins)", () => {
    const src = readFileSync(resolve(ROOT, "src/app/api/ai/form-suggest/route.ts"), "utf8");
    expect(src).toContain('currentFocus');
    expect(src).toContain('kind === "focus-session"');
    expect(src).toContain('"NO_ACTIVE_SESSION"');
    // elapsedMinutes is real math over the session's real elapsed seconds.
    expect(src).toContain("Math.max(1, Math.round(session.elapsedSeconds / 60))");
  });

  it("the focus section renders the button with the declared kind (source pin)", () => {
    // Wave #90 — /focus merged into /tasks as the «تمرکز» tab.
    const src = readFileSync(resolve(ROOT, "src/app/(dashboard)/tasks/sections/focus-section.tsx"), "utf8");
    expect(src).toContain("SmartFillButton");
    expect(src).toContain('kind="focus-session"');
    // The applied fields land in the real state setters — nothing auto-saves.
    expect(src).toContain("setResult(fields.result)");
    expect(src).toContain("setNotes(fields.notes)");
  });
});
