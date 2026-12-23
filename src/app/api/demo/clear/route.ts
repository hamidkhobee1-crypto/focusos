// POST /api/demo/clear — delete exactly the marker-scoped sample rows
// («نمونه — …») of the signed-in user (decision #43). The answer carries the
// honest per-model deletion counts so the UI can confirm what was removed.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clearDemoWorkspace } from "@/modules/demo/service";

export const POST = withApi(
  { auth: true, rateLimit: { key: "demo:clear", max: 5, windowMs: 3_600_000, user: { max: 5, windowMs: 3_600_000 } } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const counts = await clearDemoWorkspace(user.id);
    return jsonOk({ message: "دادهٔ نمونه پاک شد؛ داده‌های خودت دست‌نخورده ماند.", counts });
  }
);
