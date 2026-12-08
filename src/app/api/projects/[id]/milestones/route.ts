// GET/POST /api/projects/[id]/milestones — list or create milestones of an owned project.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { milestoneSchema } from "@/lib/validation/schemas";
import { db } from "@/lib/db";

async function requireProject(userId: string, projectId: string): Promise<void> {
  const project = await db.project.findFirst({ where: { id: projectId, userId }, select: { id: true } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
}

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  await requireProject(user.id, id);
  const milestones = await db.projectMilestone.findMany({
    where: { projectId: id, userId: user.id },
    orderBy: { createdAt: "asc" },
  });
  return jsonOk({ milestones });
});

export const POST = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects-milestones" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = milestoneSchema.parse(await req.json());
  await requireProject(user.id, id);
  const milestone = await db.projectMilestone.create({
    data: {
      projectId: id,
      userId: user.id,
      title: body.title,
      description: body.description,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.status === "DONE" ? { completedAt: new Date() } : {}),
    },
  });
  return jsonOk({ milestone });
});
