/**
 * Monthly AI cap enforcement (hardening wave) — the field that used to be
 * furniture. `UserSettings.aiMonthlyRequestCap` existed in the schema with
 * ZERO readers: whatever the user set, nothing ever enforced it (the audit's
 * confirmed dead knob). Now:
 *
 *  - every recorded AI call bumps the user's AIUsage counter for the current
 *    UTC month (atomic increment-only, same pattern as the durable rate
 *    limiter — the create race loses to P2002 and loops onto the winner's row);
 *  - the AI routes call assertMonthlyAiCap BEFORE running a model: a cap > 0
 *    is a hard ceiling answered with an honest 429 + AI_MONTHLY_CAP;
 *  - cap = 0 stays "no monthly cap" — AI remains gated by the per-route
 *    limits as before. (The old schema comment said "0 = AI disabled", but
 *    that semantic was never implemented anywhere; disabling is aiProvider =
 *    null, and no user ever had an enforced cap to lose. The change is a
 *    documentation fix, not a behavior removal.)
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** Current UTC month as `YYYY-MM` — the AIUsage period key. */
export function monthPeriodKey(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Atomic monthly usage bump. Increment-only with an exact-once create, so
 * concurrent isolates can never lose a count (a lost count here would let a
 * user exceed their own paid cap — the failure mode is stricter, never looser).
 */
export async function bumpAiUsage(userId: string, period: string = monthPeriodKey()): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const bumped = await db.aIUsage.updateMany({
      where: { userId, period },
      data: { requestCount: { increment: 1 } },
    });
    if (bumped.count > 0) return;
    try {
      await db.aIUsage.create({ data: { userId, period, requestCount: 1 } });
      return;
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;
      // Lost the create race — the winner's row exists; loop and bump it.
    }
  }
}

/**
 * The pre-flight gate for every AI route. Cap <= 0 (including the default 0)
 * never blocks — the honest "no monthly cap" contract. Cap > 0 compares the
 * CURRENT month's counter BEFORE spending the model call.
 */
export async function assertMonthlyAiCap(userId: string): Promise<void> {
  const settings = await db.userSettings.findUnique({
    where: { userId },
    select: { aiMonthlyRequestCap: true },
  });
  const cap = settings?.aiMonthlyRequestCap ?? 0;
  if (!Number.isFinite(cap) || cap <= 0) return;
  const usage = await db.aIUsage.findUnique({
    where: { userId_period: { userId, period: monthPeriodKey() } },
    select: { requestCount: true },
  });
  const used = usage?.requestCount ?? 0;
  if (used >= cap) {
    throw new ApiError(
      429,
      "AI_MONTHLY_CAP",
      `سقف ماهانهٔ درخواست‌های هوش مصنوعی شما (${cap} درخواست) پر شده است. ماه بعد دوباره فعال می‌شود یا سقف را در تنظیمات افزایش دهید.`
    );
  }
}
