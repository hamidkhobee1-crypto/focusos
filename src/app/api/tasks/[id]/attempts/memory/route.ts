// GET /api/tasks/[id]/attempts/memory — the Strategy Memory retrieval for a
// task (wave #82): same-task attempts, same-project strategy aggregates and
// similar-task aggregates, plus the advisory avoid/prefer lists. ADVISORY
// ONLY — every entry carries real sample counts and the report is flagged
// advisory; another task's history never hard-blocks anything (§3.5).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { memoryForTask } from "@/modules/execution/attempts";

export const GET = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "adaptive" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const memory = await memoryForTask(user.id, params.id);
    return jsonOk(memory);
  }
);
