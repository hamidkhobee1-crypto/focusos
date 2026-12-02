// GET /api/health — minimal unauthenticated liveness + DB reachability probe.
//
// For uptime monitoring. The payload carries no sensitive data: no user
// counts, no emails, no deployment fingerprint. A failing database probe is
// reported honestly as 503 with db:"error" — never masked as healthy.
//
// Phase G adds an honest `rateLimitTable` field ("ok" | "error") — the durable
// limiter's own table read through the same typed client the limiter uses, so
// operators can verify the L2 counter's substrate without exposing anything.
//
//   200 { ok: true,  service: "focusos", db: "ok", rateLimitTable: "ok",    checkedAt }
//   503 { ok: false, service: "focusos", db: "error", rateLimitTable: "…", checkedAt }

import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export interface HealthProbe {
  $queryRaw: (query: TemplateStringsArray) => Promise<unknown>;
  rateLimitWindow: { count: (args?: unknown) => Promise<number> };
}

export async function buildHealthResponse(prisma: HealthProbe): Promise<NextResponse> {
  const checkedAt = new Date().toISOString();
  let dbOk = true;
  let rateLimitTable: "ok" | "error" = "error";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbOk = false;
  }
  if (dbOk) {
    try {
      await prisma.rateLimitWindow.count({ where: { count: { gte: 0 } } });
      rateLimitTable = "ok";
    } catch {
      rateLimitTable = "error";
    }
  }
  return NextResponse.json(
    {
      ok: dbOk,
      service: "focusos",
      db: dbOk ? "ok" : "error",
      rateLimitTable,
      checkedAt,
    },
    { status: dbOk ? 200 : 503, headers: { "cache-control": "no-store" } }
  );
}

export async function GET(): Promise<NextResponse> {
  return buildHealthResponse(db);
}
