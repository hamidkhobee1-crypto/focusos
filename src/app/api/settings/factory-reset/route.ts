// POST /api/settings/factory-reset — wave #84 («برگرداندن به تنظیمات کارخانه
// را اضافه بکن در بخش تنظیمات»). Every UserSettings preference column returns
// to the schema's factory defaults in ONE atomic update; the account identity
// (email/password/name/avatar) and ALL business data (ideas, projects, tasks,
// attempts, finance, …) are structurally untouched — this endpoint carries no
// delete call at all. Safety state is preserved by design: the agent kill
// fuse (agentKilledAt/agentKillReason/agentPreviousMode) stays blown once
// blown — going back to factory must never silently re-arm the agent — and
// the agent heartbeat (agentLastTickAt) stays as recorded telemetry. The
// action is audited (settings.factory_reset) and rate-limited; the UI reads
// the honest per-area summary from this response.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { DEFAULT_THEME } from "@/lib/theme";

export const POST = withApi(
  { auth: true, rateLimit: { key: "settings:factory-reset", max: 3, windowMs: 3_600_000 } },
  async ({ req, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const settings = await db.userSettings.upsert({
      where: { userId: user.id },
      // A brand-new row IS the factory state — the same defaults, honestly.
      create: { userId: user.id },
      update: {
        // ── ظاهر و پایه ──
        theme: DEFAULT_THEME,
        timezone: "Asia/Tehran",
        dailyCapacityMinutes: 180,
        currency: "TOMAN", // wave #85 — factory default is Toman, never Rial
        // ── هوش مصنوعی (سقف ماهانه؛ mode از مسیر /api/agent/* می‌آید) ──
        aiProvider: null,
        aiMonthlyRequestCap: 0,
        // ── پروفایل عملیاتی شخصی ──
        skills: "[]",
        weeklyFreeHours: 0,
        budgetCap: 0,
        devices: "",
        experienceLevel: "UNKNOWN",
        projectPreferences: "",
        automationLevel: "UNKNOWN",
        constraints: "",
        shortTermGoals: "",
        longTermGoals: "",
        profileCompletedAt: null,
        // ── تمرکز (موج #۶۸) ──
        focusDefaultMinutes: 25,
        focusDurations: "[15,25,45,60]",
        focusDailyGoalMinutes: 0,
        // ── ایجنت (موج #۶۹) — kill fuse و heartbeat عمداً دست‌نخورده ──
        agentMode: "OFF",
        agentPrefs: "{}",
        agentActionsDate: "",
        agentActionsCount: 0,
        // ── سقف‌های پایداری (موج #۸۲) و یادآور escalate (موج #۸۳) ──
        persistenceAttemptsPerStrategy: 3,
        persistenceStrategies: 3,
        persistenceTotalAttempts: 9,
        persistenceTimeBudgetMinutes: 0,
        persistenceCostBudget: 0,
        escalationStaleHours: 72,
      },
    });
    await writeAudit({
      userId: user.id,
      action: "settings.factory_reset",
      entity: "UserSettings",
      entityId: settings.id,
      ip: clientIp(req),
    });
    return jsonOk({
      message:
        "تنظیمات به پیش‌فرض کارخانه بازگشت؛ حساب، داده‌های کاری و کلید قطع اضطراری ایجنت دست‌نخورده ماندند.",
      settings,
    });
  }
);
