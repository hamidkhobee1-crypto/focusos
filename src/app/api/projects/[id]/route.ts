// GET/PATCH/DELETE /api/projects/[id] — full project bundle, update (activate/pause guarded),
// DELETE = HARD delete with documented cascade (decision #25). Soft-archive is
// PATCH { status: "ARCHIVED" } and is audited as project.archived.

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { projectUpdateSchema } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { pauseProject } from "@/modules/projects/gatekeeper";
import { deleteProject } from "@/modules/projects/service";
import { setProjectObjective } from "@/modules/direction/service";
import { db } from "@/lib/db";

export const GET = withApi<{ id: string }>({ auth: true }, async ({ params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const project = await db.project.findFirst({ where: { id, userId: user.id } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  const [goals, milestones, phases, deliverables, tasks, evidence, launchItems] = await Promise.all([
    db.projectGoal.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
    db.projectMilestone.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
    db.projectPhase.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { order: "asc" },
    }),
    db.deliverable.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
    db.task.findMany({
      where: { projectId: id, userId: user.id },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        estimatedMinutes: true,
        actualMinutes: true,
        dueDate: true,
        milestoneId: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    db.evidence.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.launchItem.findMany({
      where: { projectId: id, userId: user.id },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return jsonOk({ project, goals, milestones, phases, deliverables, tasks, evidence, launchItems });
});

export const PATCH = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const body = projectUpdateSchema.parse(await req.json());
  const owned = await db.project.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!owned) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  if (body.status === "ACTIVE") {
    throw new ApiError(400, "USE_ACTIVATE_ENDPOINT", "فعال‌سازی پروژه فقط از مسیر Gatekeeper ممکن است.");
  }
  const ip = clientIp(req);
  const direct = {
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.description !== undefined ? { description: body.description } : {}),
    ...(body.continueCondition !== undefined ? { continueCondition: body.continueCondition } : {}),
    ...(body.reviseCondition !== undefined ? { reviseCondition: body.reviseCondition } : {}),
    ...(body.stopCondition !== undefined ? { stopCondition: body.stopCondition } : {}),
    ...(body.costCap !== undefined ? { costCap: body.costCap } : {}),
    ...(body.targetMetric !== undefined ? { targetMetric: body.targetMetric } : {}),
    ...(body.reviewDeadline !== undefined
      ? { reviewDeadline: body.reviewDeadline ? new Date(body.reviewDeadline) : null }
      : {}),
  };
  if (body.status === "PAUSED") {
    const reason = body.pauseReason?.trim() ?? "";
    if (!reason) throw new ApiError(400, "REASON_REQUIRED", "برای توقف پروژه، ثبت دلیل الزامی است.");
    if (Object.keys(direct).length > 0) {
      await db.project.update({ where: { id }, data: direct });
    }
    await pauseProject(user.id, id, reason);
    const paused = await db.project.findUniqueOrThrow({ where: { id } });
    // Direction link/unlink rides along when explicitly requested.
    if (body.objectiveId !== undefined) {
      await setProjectObjective(user.id, id, body.objectiveId, ip);
    }
    return jsonOk({ project: paused });
  }
  const isArchive = body.status === "ARCHIVED";
  // Direction link/unlink: ownership of the objective is validated inside
  // setProjectObjective (404 unless it belongs to the SAME user).
  if (body.objectiveId !== undefined) {
    await setProjectObjective(user.id, id, body.objectiveId, ip);
  }
  const project = await db.project.update({
    where: { id },
    data: {
      ...direct,
      ...(body.pauseReason !== undefined ? { pauseReason: body.pauseReason } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
  });
  await writeAudit({
    userId: user.id,
    action: isArchive ? "project.archived" : "project.updated",
    entity: "Project",
    entityId: id,
    meta: { status: project.status },
    ip,
  });
  return jsonOk({ project });
});

// DELETE = hard delete (decision #25): transactional cascade — goals, milestones,
// phases, deliverables, tasks (with checklists / time entries / focus sessions),
// evidence and risks are removed; experiments, financial transactions and
// decisions are only detached; TimeEntry rows are deleted explicitly (no FK).
export const DELETE = withApi<{ id: string }>(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects" } },
  async ({ req, params, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const { id } = params;
  const result = await deleteProject(user.id, id, clientIp(req));
  return jsonOk({ deleted: true, id: result.id, cascade: result.cascade });
});
