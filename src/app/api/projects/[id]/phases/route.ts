// GET/POST /api/projects/[id]/phases — list (ordered) or create phases of an owned project.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { phaseSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

async function requireProject(userId: string, projectId: string): Promise<void> {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireProject(user.id, id);
  const phases = await db.projectPhase.findMany({
    where: { projectId: id, userId: user.id },
    orderBy: { order: "asc" },
  });
  return jsonOk({ phases });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-phases" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = phaseSchema.parse(await req.json());
  await requireProject(user.id, id);
  const phase = await db.projectPhase.create({
    data: {
      projectId: id,
      userId: user.id,
      title: body.title,
      order: body.order,
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
  return jsonOk({ phase });
});
