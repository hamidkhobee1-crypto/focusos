// GET/POST /api/projects — list projects (with gatekeeper state) or create one.

import { z } from "zod";
import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { clientIp } from "@/lib/api/origin";
import { projectCreateSchema, projectStatus } from "@/lib/validation/schemas";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const listQuerySchema = z.object({ status: projectStatus.optional() });

export const GET = withApi({ auth: true }, async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const query = listQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const projects = await db.project.findMany({
    where: { userId: user.id, ...(query.status ? { status: query.status } : {}) },
    include: { _count: { select: { tasks: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const doneRows = await db.task.groupBy({
    by: ["projectId"],
    where: { userId: user.id, status: "DONE" },
    _count: { _all: true },
  });
  const doneByProject = new Map(doneRows.map((row) => [row.projectId, row._count._all]));
  const withDone = projects.map((project) => ({
    ...project,
    tasksDone: doneByProject.get(project.id) ?? 0,
  }));
  const [primary, research] = await Promise.all([
    db.project.findFirst({
      where: { userId: user.id, role: "MAIN", status: { in: ["ACTIVE", "BLOCKED"] } },
      select: { id: true, title: true, status: true, role: true },
    }),
    db.project.findFirst({
      where: { userId: user.id, role: "RESEARCH", status: "RESEARCH" },
      select: { id: true, title: true, status: true, role: true },
    }),
  ]);
  return jsonOk({
    projects: withDone,
    gatekeeper: { primary: primary ?? null, research: research ?? null },
  });
});

export const POST = withApi(
  { auth: true, rateLimit: { max: 60, windowMs: 60_000, key: "projects" } },
  async ({ req, user }) => {
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
  const body = projectCreateSchema.parse(await req.json());
  const ip = clientIp(req);
  if (body.role === "RESEARCH") {
    const existing = await db.project.findFirst({
      where: { userId: user.id, role: "RESEARCH", status: "RESEARCH" },
      select: { id: true },
    });
    if (existing) {
      throw new ApiError(409, "RESEARCH_EXISTS", "حداکثر یک پروژه‌ی تحقیقاتی مجاز است.", {
        researchProject: existing,
      });
    }
  }
  if (body.ideaId) {
    const idea = await db.idea.findFirst({ where: { id: body.ideaId, userId: user.id }, select: { id: true } });
    if (!idea) throw new ApiError(404, "IDEA_NOT_FOUND", "ایده یافت نشد.");
  }
  const project = await db.project.create({
    data: {
      userId: user.id,
      title: body.title,
      description: body.description,
      role: body.role,
      status: body.role === "RESEARCH" ? "RESEARCH" : "PLANNED",
      ideaId: body.ideaId ?? null,
      continueCondition: body.continueCondition,
      reviseCondition: body.reviseCondition,
      stopCondition: body.stopCondition,
      costCap: body.costCap,
      targetMetric: body.targetMetric,
      reviewDeadline: body.reviewDeadline ? new Date(body.reviewDeadline) : null,
    },
  });
  await writeAudit({ userId: user.id, action: "project.created", entity: "Project", entityId: project.id, ip });
  return jsonOk({ project });
});
