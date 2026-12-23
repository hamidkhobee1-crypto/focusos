/**
 * AI health ledger — §4 of the 2026-12-11 independent audit.
 *
 * The audit found that the AIRequest/AIUsage tables existed in the schema
 * with ZERO writers anywhere in src/: the product had no honest answer to
 * "is AI working, how fast, when did it last fail?" — the exact telemetry a
 * reliability-first system owes its operator. This module is the single
 * recording chokepoint (called from src/lib/ai/run.ts) plus the aggregator
 * behind GET /api/ai/status.
 *
 * Recording contract:
 *  - Fire at the END of every AI chain (success or classified failure).
 *  - Bounded (withTimeout, RECORD_TIMEOUT_MS) and swallowed on failure —
 *    telemetry must NEVER break or slow the AI path it observes.
 *  - Never records payload text. `error` carries only the failure
 *    classification + short provider detail (already redacted upstream).
 *  - Rows without an authenticated user are skipped (the AIRequest.userId FK
 *    is NOT NULL by design; every current AI endpoint is authenticated).
 */

import { db } from "@/lib/db";
import { withTimeout } from "@/lib/db-timeout";
import { bumpAiUsage } from "@/lib/ai/quota";

export const RECORD_TIMEOUT_MS = 1_500;
const DETAIL_MAX = 300;

/** Where a call came from — endpoint path + the optional AIRequest role. */
export interface AiCallContext {
  endpoint: string;
  userId: string | null;
  role?: string;
}

export type AiRequestStatus = "OK" | "ERROR" | "TIMEOUT";

export interface AiOutcome {
  status: AiRequestStatus;
  model?: string | null;
  latencyMs?: number | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  error?: string | null;
}

/** Timeout-flavoured provider failures get the dedicated status, honestly. */
export function classifyAiStatus(errorText: string | null | undefined): AiRequestStatus {
  if (errorText && /timeout|timed out|deadline|abort/i.test(errorText)) return "TIMEOUT";
  return "ERROR";
}

/** Cap + scrub a failure detail before it reaches the ledger. */
export function capDetail(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const oneLine = detail.replace(/\s+/g, " ").trim();
  return oneLine.slice(0, DETAIL_MAX) || null;
}

/** The one bounded, best-effort write. Exported for the injectable variant. */
async function defaultWriter(data: {
  userId: string;
  role: string;
  endpoint: string;
  status: string;
  model: string | null;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  error: string | null;
}): Promise<void> {
  await db.aIRequest.create({ data });
  // Hardening wave — the monthly AIUsage counter finally has a writer (it sat
  // dead in the schema with zero rows since the audit). The bump rides the
  // same bounded best-effort contract: a failed counter write is swallowed
  // exactly like a failed ledger row — telemetry never breaks the AI path.
  await bumpAiUsage(data.userId);
}

/**
 * Record one AI outcome. Never throws, never exceeds RECORD_TIMEOUT_MS.
 * `writer` is a parameter (defaulted, never mocked inside product paths) so
 * tests can assert the exact row that WOULD be written.
 */
export async function recordAiOutcome(
  ctx: AiCallContext,
  outcome: AiOutcome,
  writer: typeof defaultWriter = defaultWriter
): Promise<void> {
  if (!ctx.userId) return; // guest calls have no honest owner — skip
  try {
    await withTimeout(
      writer({
        userId: ctx.userId,
        role: ctx.role ?? "EXECUTOR",
        endpoint: ctx.endpoint,
        status: outcome.status,
        model: outcome.model ?? null,
        latencyMs: outcome.latencyMs ?? null,
        tokensIn: outcome.tokensIn ?? null,
        tokensOut: outcome.tokensOut ?? null,
        error: capDetail(outcome.error ?? null),
      }),
      RECORD_TIMEOUT_MS,
      "ai-health-record"
    );
  } catch {
    // Swallowed by design — telemetry degradation is invisible to users.
  }
}

/* ------------------------------ read path ------------------------------ */

export interface AiStatusPayload {
  providers: {
    workersAi: { configured: boolean };
    openaiCompatible: { configured: boolean; model: string | null };
  };
  lastSuccess: { endpoint: string; model: string | null; latencyMs: number | null; createdAt: string } | null;
  lastError: {
    endpoint: string;
    model: string | null;
    status: string;
    error: string | null;
    createdAt: string;
  } | null;
  window24h: {
    total: number;
    ok: number;
    error: number;
    timeout: number;
    avgLatencyMs: number | null;
    tokensIn: number | null;
    tokensOut: number | null;
  };
  rateLimitTable: "ok" | "error";
  notes: string;
}

export interface AggRow {
  status: string;
  _count: { status: number };
  _avg: { latencyMs: number | null };
  _sum: { tokensIn: number | null; tokensOut: number | null };
}

/** Pure shaping of aggregate rows — deterministic and unit-testable. */
export function shapeAiStatus(parts: {
  workersAiConfigured: boolean;
  openaiCompatibleConfigured: boolean;
  openaiCompatibleModel: string | null;
  lastSuccess: { endpoint: string; model: string | null; latencyMs: number | null; createdAt: Date } | null;
  lastError: {
    endpoint: string;
    model: string | null;
    status: string;
    error: string | null;
    createdAt: Date;
  } | null;
  groups: AggRow[];
  rateLimitTable: "ok" | "error";
}): AiStatusPayload {
  const totals = { total: 0, ok: 0, error: 0, timeout: 0, latencySum: 0, latencyN: 0 };
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;
  for (const g of parts.groups) {
    const n = g._count.status ?? 0;
    totals.total += n;
    if (g.status === "OK") {
      totals.ok += n;
      if (g._avg.latencyMs !== null && g._avg.latencyMs !== undefined) {
        totals.latencySum += g._avg.latencyMs * n;
        totals.latencyN += n;
      }
    } else if (g.status === "TIMEOUT") totals.timeout += n;
    else totals.error += n;
    if (g._sum.tokensIn !== null && g._sum.tokensIn !== undefined) {
      tokensIn = (tokensIn ?? 0) + g._sum.tokensIn;
    }
    if (g._sum.tokensOut !== null && g._sum.tokensOut !== undefined) {
      tokensOut = (tokensOut ?? 0) + g._sum.tokensOut;
    }
  }
  return {
    providers: {
      workersAi: { configured: parts.workersAiConfigured },
      openaiCompatible: {
        configured: parts.openaiCompatibleConfigured,
        model: parts.openaiCompatibleConfigured ? parts.openaiCompatibleModel : null,
      },
    },
    lastSuccess: parts.lastSuccess
      ? { ...parts.lastSuccess, createdAt: parts.lastSuccess.createdAt.toISOString() }
      : null,
    lastError: parts.lastError
      ? { ...parts.lastError, createdAt: parts.lastError.createdAt.toISOString() }
      : null,
    window24h: {
      total: totals.total,
      ok: totals.ok,
      error: totals.error,
      timeout: totals.timeout,
      avgLatencyMs: totals.latencyN > 0 ? Math.round(totals.latencySum / totals.latencyN) : null,
      tokensIn,
      tokensOut,
    },
    rateLimitTable: parts.rateLimitTable,
    notes:
      "کلیدها و نشانی پایهٔ ارائه‌دهنده هرگز در این پاسخ نمی‌آیند. هزینهٔ توکن برای Workers AI منتشر نمی‌شود؛ شمارش توکن فقط وقتی ثبت می‌شود که ارائه‌دهنده خودش آن را برگرداند.",
  };
}

/** Live aggregation for GET /api/ai/status (the route owns the DB + env). */
export async function aggregateAiStatus(parts: {
  workersAiConfigured: boolean;
  openaiCompatibleConfigured: boolean;
  openaiCompatibleModel: string | null;
  rateLimitTable: "ok" | "error";
}): Promise<AiStatusPayload> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [lastSuccess, lastError, groups] = await Promise.all([
    db.aIRequest.findFirst({
      where: { status: "OK" },
      orderBy: { createdAt: "desc" },
      select: { endpoint: true, model: true, latencyMs: true, createdAt: true },
    }),
    db.aIRequest.findFirst({
      where: { status: { in: ["ERROR", "TIMEOUT"] } },
      orderBy: { createdAt: "desc" },
      select: { endpoint: true, model: true, status: true, error: true, createdAt: true },
    }),
    db.aIRequest.groupBy({
      by: ["status"],
      where: { createdAt: { gte: since } },
      _count: { status: true },
      _avg: { latencyMs: true },
      _sum: { tokensIn: true, tokensOut: true },
    }),
  ]);
  return shapeAiStatus({
    workersAiConfigured: parts.workersAiConfigured,
    openaiCompatibleConfigured: parts.openaiCompatibleConfigured,
    openaiCompatibleModel: parts.openaiCompatibleModel,
    lastSuccess,
    lastError,
    groups: groups as unknown as AggRow[],
    rateLimitTable: parts.rateLimitTable,
  });
}
