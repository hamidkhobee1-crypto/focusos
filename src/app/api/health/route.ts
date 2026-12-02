// GET /api/health — minimal unauthenticated liveness + DB reachability probe.
//
// For uptime monitoring. The payload carries no sensitive data: no user
// counts, no emails, no deployment fingerprint. A failing database probe is
// reported honestly as 503 with db:"error" — never masked as healthy.
//
//   200 { ok: true,  service: "focusos", db: "ok",    checkedAt }
//   503 { ok: false, service: "focusos", db: "error", checkedAt }

import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export interface HealthProbe {
  $queryRaw: (query: TemplateStringsArray) => Promise<unknown>;
}

export async function buildHealthResponse(prisma: HealthProbe): Promise<NextResponse> {
  const checkedAt = new Date().toISOString();
  let dbOk = true;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbOk = false;
  }
  return NextResponse.json(
    { ok: dbOk, service: "focusos", db: dbOk ? "ok" : "error", checkedAt },
    { status: dbOk ? 200 : 503, headers: { "cache-control": "no-store" } }
  );
}

export async function GET(): Promise<NextResponse> {
  return buildHealthResponse(db);
}
