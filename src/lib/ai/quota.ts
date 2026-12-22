/**
 * Per-user AI usage accounting + quota gate (wave 0.27.0-C — the audit found
 * the AIUsage table with ZERO writers and the aiMonthlyRequestCap column
 * dead; the product had no honest cost ceiling at all).
 *
 * The contract, made real here:
 *  - EVERY recorded AI outcome (success or failure — failed attempts consume
 *    provider quota too) increments the user's AIUsage row for the current
 *    UTC month, through the same bounded-and-swallowed contract as the
 *    health ledger: telemetry/cost accounting must never break the AI path;
 *  - the cap lives on UserSettings.aiMonthlyRequestCap. The old comment
 *    claimed "0 = AI disabled" — that semantic was NEVER implemented and
 *    would have broken every existing account had it been; the honest,
 *    shipped semantic is `0 = uncapped` (provider limits still apply), a
 *    positive number = a hard monthly request ceiling;
 *  - the gate runs BEFORE any model call: a capped-out user gets the honest
 *    `user_quota` failure (mapped to 429 by errors.ts) with zero tokens
 *    spent, and every AI surface keeps its manual alternative.
 */

import { db } from "@/lib/db";
import { withTimeout } from "@/lib/db-timeout";
import { RECORD_TIMEOUT_MS } from "@/lib/ai/health";

/** The usage accounting period: the UTC month, "YYYY-MM". */
export function currentPeriod(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function defaultUsageWriter(data: {
  userId: string;
  period: string;
  tokensIn: number | null;
  tokensOut: number | null;
}): Promise<void> {
  await db.aIUsage.upsert({
    where: { userId_period: { userId: data.userId, period: data.period } },
    create: {
      userId: data.userId,
      period: data.period,
      requestCount: 1,
      tokensIn: data.tokensIn ?? 0,
      tokensOut: data.tokensOut ?? 0,
    },
    update: {
      requestCount: { increment: 1 },
      ...(data.tokensIn ? { tokensIn: { increment: data.tokensIn } } : {}),
      ...(data.tokensOut ? { tokensOut: { increment: data.tokensOut } } : {}),
    },
  });
}

/**
 * One bounded, best-effort usage increment — never throws, never slows the
 * AI path. Exported (injectable) so tests can pin the exact row semantics.
 */
export async function recordAiUsage(
  userId: string,
  tokensIn: number | null,
  tokensOut: number | null,
  usageWriter: typeof defaultUsageWriter = defaultUsageWriter
): Promise<void> {
  try {
    await withTimeout(
      usageWriter({ userId, period: currentPeriod(), tokensIn, tokensOut }),
      RECORD_TIMEOUT_MS,
      "ai-usage-record"
    );
  } catch {
    // Swallowed by design — cost accounting degradation is invisible to users.
  }
}

/**
 * Pure cap decision — the ONLY authority on whether a request may proceed.
 * `cap <= 0` means uncapped (the shipped semantic, superseding the stale
 * "0 = AI disabled" comment that never had an implementation).
 */
export function quotaDecision(
  cap: number,
  used: number
): { allowed: boolean; uncapped: boolean } {
  const uncapped = !Number.isFinite(cap) || cap <= 0;
  return { allowed: uncapped || used < cap, uncapped };
}

export interface UserQuotaState {
  period: string;
  cap: number;
  used: number;
  uncapped: boolean;
  allowed: boolean;
}

/** Live quota state for one user (both reads carry the db-level 5s bound). */
export async function getUserQuotaState(userId: string): Promise<UserQuotaState> {
  const period = currentPeriod();
  const [settings, usage] = await Promise.all([
    db.userSettings.findUnique({
      where: { userId },
      select: { aiMonthlyRequestCap: true },
    }),
    db.aIUsage.findUnique({
      where: { userId_period: { userId, period } },
      select: { requestCount: true },
    }),
  ]);
  const cap = settings?.aiMonthlyRequestCap ?? 0;
  const used = usage?.requestCount ?? 0;
  const decision = quotaDecision(cap, used);
  return { period, cap, used, uncapped: decision.uncapped, allowed: decision.allowed };
}
