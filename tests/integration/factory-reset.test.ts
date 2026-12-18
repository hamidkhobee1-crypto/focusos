/**
 * Integration — wave #84: «برگرداندن به تنظیمات کارخانه را اضافه بکن در بخش
 * تنظیمات». The REAL POST /api/settings/factory-reset route against the real
 * test database. The contract under test:
 *
 *  1. every preference column returns to the schema's factory defaults
 *     (theme, timezone, capacity, currency, caps, escalationStaleHours,
 *     agent mode/prefs, focus prefs, the whole personal profile);
 *  2. the agent kill fuse (agentKilledAt/agentKillReason/agentPreviousMode)
 *     and the heartbeat stay EXACTLY as they were — going back to factory
 *     must never silently re-arm the agent;
 *  3. business data and identity are structurally untouched (no delete call
 *     exists in the endpoint) — ideas survive, the password hash survives;
 *  4. another user's settings are untouched (strict ownership);
 *  5. the action is audited (settings.factory_reset);
 *  6. an invalid session is refused (401).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { POST as factoryResetPOST } from "@/app/api/settings/factory-reset/route";

let A: { id: string; email: string; passwordHash: string };
let B: { id: string };

function postReq() {
  return new NextRequest("http://localhost/api/settings/factory-reset", {
    method: "POST",
    headers: { "content-type": "application/json" },
  });
}

beforeAll(async () => {
  const stamp = Date.now();
  const passwordHash = await hashPassword(`factory-pass-${stamp}a1`);
  A = await db.user.create({
    data: {
      email: `factory-a-${stamp}@test.local`,
      name: "Factory User A",
      passwordHash,
      settings: { create: {} },
    },
  });
  B = await db.user.create({
    data: {
      email: `factory-b-${stamp}@test.local`,
      name: "Factory User B",
      passwordHash: await hashPassword(`factory-pass-${stamp}b1`),
      settings: {
        create: {
          theme: "DARK",
          timezone: "UTC",
          dailyCapacityMinutes: 240,
          persistenceAttemptsPerStrategy: 7,
          escalationStaleHours: 48,
        },
      },
    },
  });
  await db.userSettings.update({
    where: { userId: A.id },
    data: {
      theme: "MIDNIGHT",
      timezone: "Europe/Berlin",
      dailyCapacityMinutes: 999,
      currency: "USD",
      skills: JSON.stringify(["طراحی", "فروش"]),
      weeklyFreeHours: 12,
      experienceLevel: "EXPERT",
      automationLevel: "HIGH",
      constraints: "زمان کم",
      shortTermGoals: "هدف کوتاه",
      longTermGoals: "هدف بلند",
      profileCompletedAt: new Date(),
      focusDefaultMinutes: 90,
      focusDurations: "[30,60,90]",
      focusDailyGoalMinutes: 120,
      agentMode: "PILOT",
      agentPrefs: JSON.stringify({ maxActionsPerDay: 5 }),
      persistenceAttemptsPerStrategy: 7,
      persistenceStrategies: 6,
      persistenceTotalAttempts: 40,
      persistenceTimeBudgetMinutes: 600,
      persistenceCostBudget: 5000,
      escalationStaleHours: 48,
    },
  });
  // The kill fuse is blown — factory reset must NEVER un-blow it.
  await db.userSettings.update({
    where: { userId: A.id },
    data: {
      agentKilledAt: new Date(),
      agentKillReason: "رفتار ناخواستهٔ ایجنت",
      agentPreviousMode: "COPILOT",
      agentLastTickAt: new Date(),
    },
  });
  state.token = await signSession(A.id, 0);
});

describe("wave #84 — factory reset through the REAL route", () => {
  it("an invalid session is refused (401)", async () => {
    const saved = state.token;
    state.token = "not-a-valid-session";
    try {
      const res = await factoryResetPOST(postReq());
      expect(res.status).toBe(401);
    } finally {
      state.token = saved;
    }
  });
  it("resets every preference column to the factory defaults and preserves the kill fuse", async () => {
    const res = await factoryResetPOST(postReq());
    expect(res.status).toBe(200);

    const row = await db.userSettings.findUniqueOrThrow({ where: { userId: A.id } });
    // ── preferences are factory again ──
    expect(row.theme).toBe("LIGHT");
    expect(row.timezone).toBe("Asia/Tehran");
    expect(row.dailyCapacityMinutes).toBe(180);
    expect(row.currency).toBe("TOMAN"); // wave #85 — factory currency is Toman, never Rial
    expect(row.skills).toBe("[]");
    expect(row.weeklyFreeHours).toBe(0);
    expect(row.experienceLevel).toBe("UNKNOWN");
    expect(row.automationLevel).toBe("UNKNOWN");
    expect(row.profileCompletedAt).toBeNull();
    expect(row.focusDefaultMinutes).toBe(25);
    expect(row.focusDurations).toBe("[15,25,45,60]");
    expect(row.focusDailyGoalMinutes).toBe(0);
    expect(row.agentMode).toBe("OFF");
    expect(row.agentPrefs).toBe("{}");
    expect(row.persistenceAttemptsPerStrategy).toBe(3);
    expect(row.persistenceStrategies).toBe(3);
    expect(row.persistenceTotalAttempts).toBe(9);
    expect(row.persistenceTimeBudgetMinutes).toBe(0);
    expect(row.persistenceCostBudget).toBe(0);
    expect(row.escalationStaleHours).toBe(72);
    // ── safety state survives the reset ──
    expect(row.agentKilledAt).not.toBeNull();
    expect(row.agentKillReason).toBe("رفتار ناخواستهٔ ایجنت");
    expect(row.agentPreviousMode).toBe("COPILOT");
    expect(row.agentLastTickAt).not.toBeNull();
  });

  it("the body names the honest boundary: identity and business data untouched", async () => {
    const res = await factoryResetPOST(postReq());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { message: string } };
    expect(body.data.message).toContain("دست‌نخورده");

    const user = await db.user.findUniqueOrThrow({ where: { id: A.id } });
    expect(user.email).toBe(A.email);
    expect(user.passwordHash).toBe(A.passwordHash);
  });

  it("business data survives (the endpoint carries no delete)", async () => {
    const idea = await db.idea.create({
      data: {
        userId: A.id,
        title: "ایدهٔ واقعی پیش از ریست",
        description: "این ایده باید بعد از بازگشت به کارخانه هم همین‌جا باشد",
      },
    });
    await factoryResetPOST(postReq());
    const stored = await db.idea.findUnique({ where: { id: idea.id } });
    expect(stored?.title).toBe("ایدهٔ واقعی پیش از ریست");
    await db.idea.delete({ where: { id: idea.id } });
  });

  it("another user's settings are strictly untouched", async () => {
    await factoryResetPOST(postReq());
    const bRow = await db.userSettings.findUniqueOrThrow({ where: { userId: B.id } });
    expect(bRow.theme).toBe("DARK");
    expect(bRow.timezone).toBe("UTC");
    expect(bRow.dailyCapacityMinutes).toBe(240);
    expect(bRow.persistenceAttemptsPerStrategy).toBe(7);
    expect(bRow.escalationStaleHours).toBe(48);
  });

  it("the action is audited as settings.factory_reset", async () => {
    await factoryResetPOST(postReq());
    const audit = await db.auditLog.findFirst({
      where: { userId: A.id, action: "settings.factory_reset" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
    expect(audit?.entity).toBe("UserSettings");
  });

});
