// GET/POST /api/projects/[id]/goals — list or create goals of an owned project.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { goalSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

async function requireProject(userId: string, projectId: string): Promise<void> {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireProject(user.id, id);
  const goals = await db.projectGoal.findMany({
    where: { projectId: id, userId: user.id },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({ goals });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-goals" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = goalSchema.parse(await req.json());
  await requireProject(user.id, id);
  const goal = await db.projectGoal.create({
    data: {
      projectId: id,
      userId: user.id,
      title: body.title,
      description: body.description,
      targetDate: body.targetDate ? new Date(body.targetDate) : null,
      done: body.done ?? false,
    },
  });
  return jsonOk({ goal });
});
