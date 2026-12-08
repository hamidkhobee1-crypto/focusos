// GET/POST /api/projects/[id]/deliverables — list or create deliverables (optional task link verified).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { deliverableSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

async function requireProject(userId: string, projectId: string): Promise<void> {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireProject(user.id, id);
  const deliverables = await db.deliverable.findMany({
    where: { projectId: id, userId: user.id },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({ deliverables });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-deliverables" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = deliverableSchema.parse(await req.json());
  await requireProject(user.id, id);
  if (body.taskId) {
    const task = await db.task.findFirst({
      where: { id: body.taskId, projectId: id, userId: user.id },
      select: { id: true },
    });
    if (!task) throw new ApiError(404, "TASK_NOT_FOUND", "وظیفه یافت نشد.");
  }
  const deliverable = await db.deliverable.create({
    data: {
      projectId: id,
      userId: user.id,
      title: body.title,
      description: body.description,
      taskId: body.taskId ?? null,
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
  return jsonOk({ deliverable });
});
