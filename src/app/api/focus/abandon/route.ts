// POST /api/focus/abandon — abandon the active focus session without recording time.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { abandonFocus } from "@/modules/execution/focus";

export const POST = withApi({ auth: true }, async ({ user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  await abandonFocus(user.id);
  return jsonOk({ abandoned: true });
});
