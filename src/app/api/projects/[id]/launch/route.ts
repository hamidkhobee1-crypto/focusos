// GET/POST /api/projects/[id]/launch — the «بعد از ساخت» workspace (wave #65).
// GET returns the items plus the defense-meeting agenda stats: real,
// ledger-only numbers (tasks / finance via the real summarizeFinance engine /
// evidence / risks / linked idea score) — never an invented metric.
// POST records one small answerable item (income & sales, marketing,
// roadmap, critique, defense, improvement, competitor strategy).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { launchItemCreateSchema } from "@/lib/validation/schemas";
import { createLaunchItem, getLaunchOverview } from "@/modules/projects/launch";

export const GET = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 120, windowMs: 60_000, key: "projects-launch-get" } },
  async ({ params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    // getLaunchOverview owns the 404 PROJECT_NOT_FOUND guard.
    const overview = await getLaunchOverview(user.id, id);
    return jsonOk(overview);
  }
);

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-launch" } },
  async ({ req, params, user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const { id } = params;
    const body = launchItemCreateSchema.parse(await req.json());
    const item = await createLaunchItem(user.id, id, body, clientIp(req));
    return jsonOk({ item });
  }
);
