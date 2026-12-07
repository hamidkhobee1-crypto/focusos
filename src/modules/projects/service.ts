/**
 * Project services outside the gatekeeper lifecycle (activation / pause /
 * research live in gatekeeper.ts).
 *
 * Decision #25 — hard delete with an explicit, documented cascade:
 *  - goals / milestones / phases / deliverables / tasks (with their checklists,
 *    time entries and focus sessions through the task cascade) / evidence /
 *    risks → deleted by DB FK cascades,
 *  - experiments / financial transactions / decisions → only detached
 *    (onDelete: SetNull) so financial and decision history survive,
 *  - TimeEntry carries a plain projectId column with NO Prisma relation; those
 *    rows are deleted explicitly, otherwise they would dangle after the delete.
 * The whole operation runs in one transaction and is audited as project.deleted.
 */

import { ApiError } from "@/lib/api/response";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";

export async function deleteProject(userId: string, projectId: string, ip?: string) {
  const project = await db.project.findFirst({ where: { id: projectId, userId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");

  // Counts are evidence for the audit trail — what actually went away.
  const cascade = {
    tasks: await db.task.count({ where: { projectId, userId } }),
    evidence: await db.evidence.count({ where: { projectId, userId } }),
    risks: await db.risk.count({ where: { projectId, userId } }),
  };

  await db.$transaction(async (tx) => {
    // No FK on TimeEntry.projectId → explicit delete (documented policy).
    await tx.timeEntry.deleteMany({ where: { projectId } });
    // Everything else cascades through the schema FKs.
    await tx.project.delete({ where: { id: projectId } });
  });

  await writeAudit({
    userId,
    action: "project.deleted",
    entity: "Project",
    entityId: projectId,
    meta: { title: project.title, status: project.status, cascade },
    ip,
  });

  return { id: projectId, cascade };
}
