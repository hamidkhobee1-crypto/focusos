// GET /api/ai/status — AI System Status (2026-12-11 independent audit §4).
//
// One honest answer to "is AI working here, and when did it last fail?":
// provider configuration (booleans only — keys and base URLs NEVER appear),
// the last successful / failed AI request from the AIRequest ledger,
// a 24h aggregate (count/latency/tokens when the provider reports them) and
// the durable rate-limit substrate health. Read-only, authenticated.

import { jsonOk, withApi } from "@/lib/api/response";
import { aggregateAiStatus } from "@/lib/ai/health";
import { getUserQuotaState } from "@/lib/ai/quota";
import { resolveHttpProvider } from "@/lib/ai/provider";
import { workersAiAvailable } from "@/lib/ai/run";
import { db } from "@/lib/db";
import { DB_QUERY_TIMEOUT_MS, withTimeout } from "@/lib/db-timeout";

export const dynamic = "force-dynamic";

/** Same substrate probe as /api/health — bounded, read-only, honest. */
async function rateLimitTableHealth(): Promise<"ok" | "error"> {
  try {
    await withTimeout(db.rateLimitWindow.count(), DB_QUERY_TIMEOUT_MS, "ai-status:rateLimitTable");
    return "ok";
  } catch {
    return "error";
  }
}

export const GET = withApi({ auth: true }, async ({ user }) => {
  const [workersAi, rateLimitTable] = await Promise.all([
    workersAiAvailable(),
    rateLimitTableHealth(),
  ]);
  const provider = resolveHttpProvider(process.env as Record<string, string | undefined>);
  const status = await aggregateAiStatus({
    workersAiConfigured: workersAi,
    openaiCompatibleConfigured: provider !== null,
    openaiCompatibleModel: provider?.model ?? null,
    rateLimitTable,
  });
  // Wave 0.27.0-C — the caller's OWN usage + cap travels with the status so
  // the cost contract is observable by the person it applies to (the pure
  // aggregate shape stays untouched for its pinned tests).
  const myUsage = user ? await getUserQuotaState(user.id) : null;
  return jsonOk({ ...status, myUsage });
});
