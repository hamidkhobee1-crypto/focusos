/**
 * Objectives & Key Results service (wave 0.27.0-B).
 *
 * The cross-project top half of the chain: Objective → KeyResult →
 * (Task | Evidence). Every read/write is user-scoped; every write follows
 * the hardening-0.27.0-A pattern (scoped updateMany/deleteMany, honest 404
 * on a lost race), and progress is computed by the pure derivation in
 * progress.ts — never stored, never user-settable.
 *
 * Cascade semantics (schema-level, matching the house discipline):
 *  - Objective delete → KeyResults cascade;
 *  - KeyResult delete → Task.keyResultId / Evidence.keyResultId → SetNull
 *    (the work and the evidence survive; only the link dissolves).
 */

import { ApiError } from "@/lib/api/api-error";
import { db } from "@/lib/db";
import { objectiveProgressPercent, keyResultProgressPercent } from "@/modules/objectives/progress";

type KeyResultRow = Awaited<ReturnType<typeof db.keyResult.findFirstOrThrow>> & {
  _count?: { tasks: number; evidence: number };
};

type ObjectiveRow = Awaited<ReturnType<typeof db.objective.findFirstOrThrow>> & {
  keyResults: KeyResultRow[];
};

export interface KeyResultDTO {
  id: string;
  objectiveId: string;
  title: string;
  unit: string;
  direction: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
  status: string;
  dueDate: string | null;
  progressPercent: number | null;
  taskCount: number;
  evidenceCount: number;
}

export interface ObjectiveDTO {
  id: string;
  title: string;
  description: string;
  horizon: string;
  status: string;
  dueDate: string | null;
  createdAt: string;
  progressPercent: number | null;
  keyResults: KeyResultDTO[];
}

function toKeyResultDTO(kr: KeyResultRow): KeyResultDTO {
  return {
    id: kr.id,
    objectiveId: kr.objectiveId,
    title: kr.title,
    unit: kr.unit,
    direction: kr.direction,
    startValue: kr.startValue,
    targetValue: kr.targetValue,
    currentValue: kr.currentValue,
    status: kr.status,
    dueDate: kr.dueDate ? kr.dueDate.toISOString() : null,
    progressPercent: keyResultProgressPercent(kr),
    taskCount: kr._count?.tasks ?? 0,
    evidenceCount: kr._count?.evidence ?? 0,
  };
}

function toObjectiveDTO(objective: ObjectiveRow): ObjectiveDTO {
  const keyResults = objective.keyResults.map(toKeyResultDTO);
  return {
    id: objective.id,
    title: objective.title,
    description: objective.description,
    horizon: objective.horizon,
    status: objective.status,
    dueDate: objective.dueDate ? objective.dueDate.toISOString() : null,
    createdAt: objective.createdAt.toISOString(),
    progressPercent: objectiveProgressPercent(keyResults),
    keyResults,
  };
}

const OBJECTIVE_INCLUDE = {
  keyResults: {
    include: { _count: { select: { tasks: true, evidence: true } } },
    orderBy: { createdAt: "asc" as const },
  },
};

export async function listObjectives(userId: string): Promise<ObjectiveDTO[]> {
  const rows = await db.objective.findMany({
    where: { userId },
    include: OBJECTIVE_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 101,
  });
  const dtos = rows.map(toObjectiveDTO);
  // ACTIVE first (newest first inside each group); ACHIEVED/DROPPED after.
  return dtos.sort((a, b) => {
    const aActive = a.status === "ACTIVE" ? 0 : 1;
    const bActive = b.status === "ACTIVE" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function getObjective(userId: string, id: string): Promise<ObjectiveDTO> {
  const row = await db.objective.findFirst({
    where: { id, userId },
    include: OBJECTIVE_INCLUDE,
  });
  if (!row) throw new ApiError(404, "OBJECTIVE_NOT_FOUND", "هدف یافت نشد.");
  return toObjectiveDTO(row);
}

export interface ObjectiveCreateInput {
  title: string;
  description: string;
  horizon: string;
  dueDate?: string | null;
}

export async function createObjective(userId: string, input: ObjectiveCreateInput): Promise<ObjectiveDTO> {
  const row = await db.objective.create({
    data: {
      userId,
      title: input.title,
      description: input.description,
      horizon: input.horizon,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    },
    include: OBJECTIVE_INCLUDE,
  });
  return toObjectiveDTO(row);
}

export interface ObjectiveUpdateInput {
  title?: string;
  description?: string;
  horizon?: string;
  status?: string;
  dueDate?: string | null;
}

export async function updateObjective(
  userId: string,
  id: string,
  patch: ObjectiveUpdateInput
): Promise<ObjectiveDTO> {
  const updated = await db.objective.updateMany({
    where: { id, userId },
    data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.horizon !== undefined ? { horizon: patch.horizon } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.dueDate !== undefined
        ? { dueDate: patch.dueDate ? new Date(patch.dueDate) : null }
        : {}),
    },
  });
  if (updated.count === 0) {
    throw new ApiError(404, "OBJECTIVE_NOT_FOUND", "هدف یافت نشد.");
  }
  return getObjective(userId, id);
}

export async function deleteObjective(userId: string, id: string): Promise<void> {
  const deleted = await db.objective.deleteMany({ where: { id, userId } });
  if (deleted.count === 0) {
    throw new ApiError(404, "OBJECTIVE_NOT_FOUND", "هدف یافت نشد.");
  }
}

export interface KeyResultCreateInput {
  title: string;
  unit: string;
  direction: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
  dueDate?: string | null;
}

export async function createKeyResult(
  userId: string,
  objectiveId: string,
  input: KeyResultCreateInput
): Promise<KeyResultDTO> {
  const objective = await db.objective.findFirst({
    where: { id: objectiveId, userId },
    select: { id: true },
  });
  if (!objective) throw new ApiError(404, "OBJECTIVE_NOT_FOUND", "هدف یافت نشد.");
  const row = await db.keyResult.create({
    data: {
      userId,
      objectiveId,
      title: input.title,
      unit: input.unit,
      direction: input.direction,
      startValue: input.startValue,
      targetValue: input.targetValue,
      currentValue: input.currentValue,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    },
    include: { _count: { select: { tasks: true, evidence: true } } },
  });
  return toKeyResultDTO(row);
}

export interface KeyResultUpdateInput {
  title?: string;
  unit?: string;
  direction?: string;
  startValue?: number;
  targetValue?: number;
  currentValue?: number;
  status?: string;
  dueDate?: string | null;
}

export async function updateKeyResult(
  userId: string,
  id: string,
  patch: KeyResultUpdateInput
): Promise<KeyResultDTO> {
  const updated = await db.keyResult.updateMany({
    where: { id, userId },
    data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
      ...(patch.direction !== undefined ? { direction: patch.direction } : {}),
      ...(patch.startValue !== undefined ? { startValue: patch.startValue } : {}),
      ...(patch.targetValue !== undefined ? { targetValue: patch.targetValue } : {}),
      ...(patch.currentValue !== undefined ? { currentValue: patch.currentValue } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.dueDate !== undefined
        ? { dueDate: patch.dueDate ? new Date(patch.dueDate) : null }
        : {}),
    },
  });
  if (updated.count === 0) {
    throw new ApiError(404, "KEY_RESULT_NOT_FOUND", "نتیجهٔ کلیدی یافت نشد.");
  }
  const row = await db.keyResult.findFirstOrThrow({
    where: { id, userId },
    include: { _count: { select: { tasks: true, evidence: true } } },
  });
  return toKeyResultDTO(row);
}

export async function deleteKeyResult(userId: string, id: string): Promise<void> {
  const deleted = await db.keyResult.deleteMany({ where: { id, userId } });
  if (deleted.count === 0) {
    throw new ApiError(404, "KEY_RESULT_NOT_FOUND", "نتیجهٔ کلیدی یافت نشد.");
  }
}

/** Shared by the task/evidence routes: a KR link must be the user's OWN. */
export async function requireOwnedKeyResult(userId: string, keyResultId: string): Promise<void> {
  const kr = await db.keyResult.findFirst({
    where: { id: keyResultId, userId },
    select: { id: true },
  });
  if (!kr) throw new ApiError(404, "KEY_RESULT_NOT_FOUND", "نتیجهٔ کلیدی یافت نشد.");
}
