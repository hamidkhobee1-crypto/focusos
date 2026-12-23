/**
 * Direction chain service (hardening/structure wave): Vision → Objective →
 * KeyResult → Project → Milestone → Task → Evidence. The planning chain's
 * top half — previously the product had NOTHING above a project (the audit's
 * confirmed gap), so a user's direction lived nowhere and progress was an
 * opinion instead of a number.
 *
 * Honesty rules carried through every function:
 *  - everything is user-authored; ""/0/null = honestly "not provided yet",
 *    never fabricated;
 *  - every query is owner-scoped (userId in every where clause);
 *  - a Vision's objectives+key results travel in ONE bounded read;
 *  - KR progress is an explicit, audited manual update — the system never
 *    invents a currentValue from thin air;
 *  - deleting an Objective (Cascade) removes its key results but the linked
 *    Projects survive with objectiveId set NULL (SetNull FK) — direction
 *    metadata never deletes real work.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";

// ----------------------------- helpers -----------------------------

function requireOwned<T extends { userId: string }>(row: T | null, userId: string, code: string, message: string): T {
  if (!row || row.userId !== userId) throw new ApiError(404, code, message);
  return row;
}

// ----------------------------- visions -----------------------------

export async function listDirectionTree(userId: string) {
  const visions = await db.vision.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      objectives: {
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          keyResults: { orderBy: { createdAt: "asc" }, take: 50 },
          _count: { select: { projects: true } },
        },
      },
    },
  });
  return visions;
}

export async function createVision(
  userId: string,
  input: { title: string; statement?: string; horizonYear?: number },
  ip?: string
) {
  const vision = await db.vision.create({
    data: {
      userId,
      title: input.title.trim(),
      statement: (input.statement ?? "").trim(),
      horizonYear: input.horizonYear ?? 0,
    },
  });
  await writeAudit({ userId, action: "vision.created", entity: "Vision", entityId: vision.id, meta: { title: vision.title }, ip });
  return vision;
}

export async function updateVision(
  userId: string,
  id: string,
  patch: { title?: string; statement?: string; horizonYear?: number; active?: boolean },
  ip?: string
) {
  const vision = requireOwned(
    await db.vision.findUnique({ where: { id } }),
    userId,
    "VISION_NOT_FOUND",
    "چشم‌انداز یافت نشد."
  );
  const updated = await db.vision.update({
    where: { id: vision.id },
    data: {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.statement !== undefined ? { statement: patch.statement.trim() } : {}),
      ...(patch.horizonYear !== undefined ? { horizonYear: patch.horizonYear } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
    },
  });
  await writeAudit({ userId, action: "vision.updated", entity: "Vision", entityId: id, meta: patch, ip });
  return updated;
}

export async function deleteVision(userId: string, id: string, ip?: string) {
  const vision = requireOwned(
    await db.vision.findUnique({ where: { id } }),
    userId,
    "VISION_NOT_FOUND",
    "چشم‌انداز یافت نشد."
  );
  await db.vision.delete({ where: { id: vision.id } }); // objectives cascade; projects SetNull
  await writeAudit({ userId, action: "vision.deleted", entity: "Vision", entityId: id, ip });
  return { deleted: true as const };
}

// ----------------------------- objectives -----------------------------

export async function createObjective(
  userId: string,
  input: { visionId: string; title: string; startDate?: string | null; endDate?: string | null },
  ip?: string
) {
  requireOwned(
    await db.vision.findUnique({ where: { id: input.visionId } }),
    userId,
    "VISION_NOT_FOUND",
    "چشم‌انداز یافت نشد."
  );
  const objective = await db.objective.create({
    data: {
      userId,
      visionId: input.visionId,
      title: input.title.trim(),
      ...(input.startDate ? { startDate: new Date(input.startDate) } : {}),
      ...(input.endDate ? { endDate: new Date(input.endDate) } : {}),
    },
  });
  await writeAudit({ userId, action: "objective.created", entity: "Objective", entityId: objective.id, meta: { visionId: input.visionId, title: objective.title }, ip });
  return objective;
}

export async function updateObjective(
  userId: string,
  id: string,
  patch: { title?: string; status?: string; startDate?: string | null; endDate?: string | null },
  ip?: string
) {
  const objective = requireOwned(
    await db.objective.findUnique({ where: { id } }),
    userId,
    "OBJECTIVE_NOT_FOUND",
    "هدف یافت نشد."
  );
  const updated = await db.objective.update({
    where: { id: objective.id },
    data: {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.startDate !== undefined ? { startDate: patch.startDate ? new Date(patch.startDate) : null } : {}),
      ...(patch.endDate !== undefined ? { endDate: patch.endDate ? new Date(patch.endDate) : null } : {}),
    },
  });
  await writeAudit({ userId, action: "objective.updated", entity: "Objective", entityId: id, meta: patch, ip });
  return updated;
}

export async function deleteObjective(userId: string, id: string, ip?: string) {
  const objective = requireOwned(
    await db.objective.findUnique({ where: { id } }),
    userId,
    "OBJECTIVE_NOT_FOUND",
    "هدف یافت نشد."
  );
  await db.objective.delete({ where: { id: objective.id } });
  await writeAudit({ userId, action: "objective.deleted", entity: "Objective", entityId: id, ip });
  return { deleted: true as const };
}

// ----------------------------- key results -----------------------------

export async function createKeyResult(
  userId: string,
  input: {
    objectiveId: string;
    title: string;
    unit?: string;
    baselineValue?: number;
    targetValue?: number;
    dueDate?: string | null;
  },
  ip?: string
) {
  requireOwned(
    await db.objective.findUnique({ where: { id: input.objectiveId } }),
    userId,
    "OBJECTIVE_NOT_FOUND",
    "هدف یافت نشد."
  );
  const kr = await db.keyResult.create({
    data: {
      userId,
      objectiveId: input.objectiveId,
      title: input.title.trim(),
      unit: (input.unit ?? "").trim(),
      baselineValue: input.baselineValue ?? 0,
      targetValue: input.targetValue ?? 0,
      ...(input.dueDate ? { dueDate: new Date(input.dueDate) } : {}),
    },
  });
  await writeAudit({
    userId,
    action: "key_result.created",
    entity: "KeyResult",
    entityId: kr.id,
    meta: { objectiveId: input.objectiveId, title: kr.title, target: kr.targetValue, unit: kr.unit },
    ip,
  });
  return kr;
}

export async function updateKeyResult(
  userId: string,
  id: string,
  patch: {
    title?: string;
    unit?: string;
    baselineValue?: number;
    targetValue?: number;
    currentValue?: number;
    dueDate?: string | null;
    status?: string;
  },
  ip?: string
) {
  const kr = requireOwned(
    await db.keyResult.findUnique({ where: { id } }),
    userId,
    "KEY_RESULT_NOT_FOUND",
    "نتیجهٔ کلیدی یافت نشد."
  );
  const updated = await db.keyResult.update({
    where: { id: kr.id },
    data: {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.unit !== undefined ? { unit: patch.unit.trim() } : {}),
      ...(patch.baselineValue !== undefined ? { baselineValue: patch.baselineValue } : {}),
      ...(patch.targetValue !== undefined ? { targetValue: patch.targetValue } : {}),
      ...(patch.currentValue !== undefined ? { currentValue: patch.currentValue } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate ? new Date(patch.dueDate) : null } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
    },
  });
  // The progress update is the one audited write that turns an opinion into
  // a number — the old and new values both travel in the audit row.
  await writeAudit({
    userId,
    action: "key_result.updated",
    entity: "KeyResult",
    entityId: id,
    meta: { ...patch, previousCurrentValue: kr.currentValue },
    ip,
  });
  return updated;
}

export async function deleteKeyResult(userId: string, id: string, ip?: string) {
  const kr = requireOwned(
    await db.keyResult.findUnique({ where: { id } }),
    userId,
    "KEY_RESULT_NOT_FOUND",
    "نتیجهٔ کلیدی یافت نشد."
  );
  await db.keyResult.delete({ where: { id: kr.id } });
  await writeAudit({ userId, action: "key_result.deleted", entity: "KeyResult", entityId: id, ip });
  return { deleted: true as const };
}

// ----------------------------- project link -----------------------------

/**
 * Link or unlink a project to an Objective. The objective must belong to the
 * SAME user (ownership validated here, not trusted from the client); `null`
 * unlinks. The project row itself is untouched beyond the FK column.
 */
export async function setProjectObjective(userId: string, projectId: string, objectiveId: string | null, ip?: string) {
  const project = requireOwned(
    await db.project.findUnique({ where: { id: projectId } }),
    userId,
    "PROJECT_NOT_FOUND",
    "پروژه یافت نشد."
  );
  if (objectiveId) {
    requireOwned(
      await db.objective.findUnique({ where: { id: objectiveId } }),
      userId,
      "OBJECTIVE_NOT_FOUND",
      "هدف یافت نشد یا به شما تعلق ندارد."
    );
  }
  const updated = await db.project.update({
    where: { id: project.id },
    data: { objectiveId },
  });
  await writeAudit({
    userId,
    action: "project.objective_linked",
    entity: "Project",
    entityId: projectId,
    meta: { objectiveId },
    ip,
  });
  return updated;
}
