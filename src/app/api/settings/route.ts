// GET/PATCH /api/settings — read or update the user profile and preferences.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { settingsUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export const GET = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id },
    update: {},
  });
  return jsonOk({ user, settings });
});

export const PATCH = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "settings" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = settingsUpdateSchema.parse(await req.json());
  if (body.name) {
    await db.user.update({ where: { id: user.id }, data: { name: body.name } });
  }
  const settingsData = {
    ...(body.theme !== undefined ? { theme: body.theme } : {}),
    ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
    ...(body.dailyCapacityMinutes !== undefined ? { dailyCapacityMinutes: body.dailyCapacityMinutes } : {}),
    ...(body.currency !== undefined ? { currency: body.currency } : {}),
    // ── AI usage ceiling (wave 0.27.0-C) — enforced by src/lib/ai/quota.ts ──
    ...(body.aiMonthlyRequestCap !== undefined ? { aiMonthlyRequestCap: body.aiMonthlyRequestCap } : {}),
    // ── Focus timer preferences (wave #68) ──
    ...(body.focusDefaultMinutes !== undefined ? { focusDefaultMinutes: body.focusDefaultMinutes } : {}),
    ...(body.focusDurations !== undefined ? { focusDurations: JSON.stringify(body.focusDurations) } : {}),
    ...(body.focusDailyGoalMinutes !== undefined ? { focusDailyGoalMinutes: body.focusDailyGoalMinutes } : {}),
    // ── AI Agent preferences (wave #69) — mode/kill go through /api/agent/* ──
    ...(body.agentPrefs !== undefined ? { agentPrefs: JSON.stringify(body.agentPrefs) } : {}),
    // ── Personal Operating Profile ──
    ...(body.skills !== undefined ? { skills: JSON.stringify(body.skills) } : {}),
    ...(body.weeklyFreeHours !== undefined ? { weeklyFreeHours: body.weeklyFreeHours } : {}),
    ...(body.budgetCap !== undefined ? { budgetCap: body.budgetCap } : {}),
    ...(body.devices !== undefined ? { devices: body.devices } : {}),
    ...(body.experienceLevel !== undefined ? { experienceLevel: body.experienceLevel } : {}),
    ...(body.projectPreferences !== undefined ? { projectPreferences: body.projectPreferences } : {}),
    ...(body.automationLevel !== undefined ? { automationLevel: body.automationLevel } : {}),
    ...(body.constraints !== undefined ? { constraints: body.constraints } : {}),
    ...(body.shortTermGoals !== undefined ? { shortTermGoals: body.shortTermGoals } : {}),
    ...(body.longTermGoals !== undefined ? { longTermGoals: body.longTermGoals } : {}),
    // ── P1-W2 (wave 0.31.0) — Revenue Profile completion (§7.1) ──
    ...(body.languages !== undefined ? { languages: body.languages } : {}),
    ...(body.marketRegion !== undefined ? { marketRegion: body.marketRegion } : {}),
    ...(body.paymentConstraints !== undefined ? { paymentConstraints: body.paymentConstraints } : {}),
    ...(body.availableResources !== undefined ? { availableResources: body.availableResources } : {}),
    // ── Adaptive persistence caps (wave #82) — backend-enforced ceilings ──
    ...(body.persistenceAttemptsPerStrategy !== undefined ? { persistenceAttemptsPerStrategy: body.persistenceAttemptsPerStrategy } : {}),
    ...(body.persistenceStrategies !== undefined ? { persistenceStrategies: body.persistenceStrategies } : {}),
    ...(body.persistenceTotalAttempts !== undefined ? { persistenceTotalAttempts: body.persistenceTotalAttempts } : {}),
    ...(body.persistenceTimeBudgetMinutes !== undefined ? { persistenceTimeBudgetMinutes: body.persistenceTimeBudgetMinutes } : {}),
    ...(body.persistenceCostBudget !== undefined ? { persistenceCostBudget: body.persistenceCostBudget } : {}),
    // ── Stale escalation reminder (wave #83) — additive, user-tunable ──
    ...(body.escalationStaleHours !== undefined ? { escalationStaleHours: body.escalationStaleHours } : {}),
    ...(body.markProfileComplete ? { profileCompletedAt: new Date() } : {}),
  };
  const settings = await db.userSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...settingsData },
    update: settingsData,
  });
  await writeAudit({
    userId: user.id,
    action: body.markProfileComplete ? "profile.saved" : "settings.updated",
    entity: "UserSettings",
    entityId: settings.id,
    ip: clientIp(req),
  });
  const updatedUser = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { id: true, email: true, name: true },
  });
  return jsonOk({ user: updatedUser, settings });
});
