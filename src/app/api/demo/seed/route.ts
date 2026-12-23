// POST /api/demo/seed — fill the signed-in user's account with the coherent
// sample workspace (decision #43). Marker-scoped rows only; the user's own
// data is never touched. Rate-limited hard: seeding is a heavy write and
// double-seeding is refused by the service with an honest 409.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { seedDemoWorkspace } from "@/modules/demo/service";

export const POST = withApi(
  { auth: true, rateLimit: { key: "demo:seed", max: 3, windowMs: 3_600_000, user: { max: 3, windowMs: 3_600_000 } } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    const counts = await seedDemoWorkspace(user.id);
    return jsonOk({
      message: "دادهٔ نمونه بارگذاری شد؛ حالا می‌توانی محصول را روی دادهٔ واقعی‌نما بشناسی.",
      counts,
    });
  }
);
