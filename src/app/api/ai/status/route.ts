// GET /api/ai/status — AI System Status (2026-12-11 independent audit §4).
//
// One honest answer to "is AI working here, and when did it last fail?":
// provider configuration (booleans only — keys and base URLs NEVER appear),
// the last successful / failed AI request from the AIRequest ledger,
// a 24h aggregate (count/latency/tokens when the provider reports them) and
// the durable rate-limit substrate health. Read-only, authenticated.

import { jsonOk, withApi } from "@/lib/api/response";
import { aggregateAiStatus } from "@/lib/ai/health";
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

export const GET = withApi({ auth: true }, async () => {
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
  return jsonOk(status);
});
