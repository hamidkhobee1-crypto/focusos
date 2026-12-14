/**
 * Project Gatekeeper — the anti-scatter core.
 *
 * Invariants (unit-tested as pure rules, enforced server-side as services):
 *  1. At most ONE project with status ACTIVE (the "primary project").
 *  2. At most ONE non-archived project with role RESEARCH.
 *  3. Starting a new project requires an explicit decision about the current primary.
 *  4. Switching the primary requires explicit user confirmation and is journaled.
 *  5. Nothing is ever auto-cancelled for delay — pauses carry a human reason.
 */

import { db, type Transaction } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";

export interface GatekeeperProjectLite {
  id: string;
  title: string;
  status: string;
  role: string;
}

export const ACTIVE_STATUSES = ["ACTIVE", "BLOCKED"] as const; // BLOCKED still occupies the primary slot

export interface GatekeeperState {
  primary: GatekeeperProjectLite | null;
  research: GatekeeperProjectLite | null;
  violations: string[];
}

/** Pure rule evaluation over the user's projects. */
export function evaluateGatekeeperState(projects: GatekeeperProjectLite[]): GatekeeperState {
  const active = projects.filter((p) => (ACTIVE_STATUSES as readonly string[]).includes(p.status) && p.role === "MAIN");
  const research = projects.filter((p) => p.status === "RESEARCH");
  const violations: string[] = [];
  if (active.length > 1) {
    violations.push(`بیش از یک پروژه‌ی اصلی فعال وجود دارد (${active.length}).`);
  }
  if (research.length > 1) {
    violations.push(`بیش از یک پروژه‌ی تحقیقاتی وجود دارد (${research.length}).`);
  }
  return {
    primary: active[0] ?? null,
    research: research[0] ?? null,
    violations,
  };
}

async function getUserProjects(userId: string, tx: Transaction | typeof db = db) {
  return tx.project.findMany({
    where: { userId, status: { notIn: ["ARCHIVED", "CANCELLED", "COMPLETED"] } },
    select: { id: true, title: true, status: true, role: true },
  });
}

/**
 * Activate a MAIN project. If another primary is active, the caller must pass
 * confirmSwitch=true — otherwise a 409 with the blocking project is returned.
 * The switch is journaled as a Decision and audited.
 */
export async function activateProject(
  userId: string,
  projectId: string,
  confirmSwitch: boolean,
  ip?: string
): Promise<{ project: { id: string; title: string }; pausedProject: { id: string; title: string } | null }> {
  let auditMeta: Record<string, unknown> = {};
  const outcome = await db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true, title: true, status: true, role: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
    if (project.role !== "MAIN") {
      throw new ApiError(400, "ROLE_MISMATCH", "فقط پروژه‌ی اصلی می‌تواند فعال شود. برای تحقیق از نقش RESEARCH استفاده کنید.");
    }
    const state = evaluateGatekeeperState(await getUserProjects(userId, tx));
    let pausedProject: { id: string; title: string } | null = null;
    if (state.primary && state.primary.id !== projectId) {
      if (!confirmSwitch) {
        throw new ApiError(409, "PRIMARY_ACTIVE_EXISTS", "هم‌اکنون یک پروژه‌ی اصلی فعال دارید. برای تغییر، تأیید صریح لازم است.", {
          activeProject: state.primary,
        });
      }
      const now = new Date();
      await tx.project.update({
        where: { id: state.primary.id },
        data: { status: "PAUSED", pauseReason: "جایگزینی با تصمیم صریح کاربر", updatedAt: now },
      });
      await tx.decision.create({
        data: {
          userId,
          projectId,
          kind: "PROJECT_SWITCH",
          title: `تغییر پروژه‌ی اصلی به «${project.title}»`,
          reason: "تصمیم صریح کاربر در فرآیند Gatekeeper",
          expectedOutcome: "تمرکز روی پروژه‌ی جدید و توقف منطقی پروژه‌ی قبلی",
        },
      });
      pausedProject = { id: state.primary.id, title: state.primary.title };
    }
    await tx.project.update({
      where: { id: projectId },
      data: { status: "ACTIVE", activatedAt: new Date(), pauseReason: null },
    });
    auditMeta = { confirmSwitch, pausedProjectId: pausedProject?.id ?? null };
    return { project: { id: project.id, title: project.title }, pausedProject };
  });
  // Audit AFTER the transaction commits (SQLite write-lock friendly).
  await writeAudit({
    userId,
    action: "project.activated",
    entity: "Project",
    entityId: projectId,
    meta: auditMeta,
    ip,
  });
  return outcome;
}

/** Pause the primary with a mandatory human reason. */
export async function pauseProject(userId: string, projectId: string, reason: string): Promise<void> {
  const project = await db.project.findFirst({ where: { id: projectId, userId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
  if (!reason.trim()) {
    throw new ApiError(400, "REASON_REQUIRED", "برای توقف پروژه، ثبت دلیل الزامی است.");
  }
  await db.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: { status: "PAUSED", pauseReason: reason.trim() },
    });
    await tx.decision.create({
      data: {
        userId,
        projectId,
        kind: "STOP",
        title: `توقف پروژه‌ی «${project.title}»`,
        reason: reason.trim(),
      },
    });
    await writeAudit({ userId, action: "project.paused", entity: "Project", entityId: projectId });
  });
}

/** Ensure at most one RESEARCH project, then set the role/status. */
export async function startResearch(
  userId: string,
  projectId: string
): Promise<void> {
  await db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true, title: true, role: true, status: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
    const existing = await tx.project.findFirst({
      where: { userId, role: "RESEARCH", status: "RESEARCH", id: { not: projectId } },
      select: { id: true, title: true },
    });
    if (existing) {
      throw new ApiError(409, "RESEARCH_EXISTS", "حداکثر یک پروژه‌ی تحقیقاتی مجاز است.", {
        researchProject: existing,
      });
    }
    await tx.project.update({ where: { id: projectId }, data: { role: "RESEARCH", status: "RESEARCH" } });
  });
  // Audit AFTER the transaction commits (SQLite write-lock friendly — an
  // in-transaction audit write deadlocks the single writer). The original
  // line here sat after a `return db.$transaction(...)` and was unreachable
  // dead code; this restores the audit for real.
  await writeAudit({ userId, action: "project.research_started", entity: "Project", entityId: projectId });
}

/**
 * «پایان ساخت و ورود به فاز پس از انتشار» — the ONLY code path that ever sets
 * status="COMPLETED" (wave #65). The reason is mandatory and journaled as
 * Decision(kind EXIT): finishing the build is a real, answerable decision,
 * never a silent disappearance. By gatekeeper design COMPLETED releases the
 * primary slot — the owner may start the next single project.
 */
export async function completeProject(
  userId: string,
  projectId: string,
  reason: string,
  ip?: string
): Promise<{ project: { id: string; title: string; launchedAt: Date | null } }> {
  if (!reason.trim() || reason.trim().length < 5) {
    throw new ApiError(400, "REASON_REQUIRED", "ثبت دلیل پایان ساخت الزامی است.");
  }
  let auditMeta: Record<string, unknown> = {};
  const outcome = await db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: { id: projectId, userId },
      select: { id: true, title: true, status: true, role: true },
    });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "پروژه یافت نشد.");
    if (project.role !== "MAIN") {
      throw new ApiError(400, "ROLE_MISMATCH", "فقط پروژه‌ی اصلی وارد فاز پس از انتشار می‌شود.");
    }
    if (project.status === "COMPLETED") {
      throw new ApiError(409, "ALREADY_COMPLETED", "این پروژه از قبل به فاز پس از انتشار رفته است.");
    }
    const launchedAt = new Date();
    await tx.project.update({
      where: { id: projectId },
      data: { status: "COMPLETED", launchedAt, pauseReason: null },
    });
    await tx.decision.create({
      data: {
        userId,
        projectId,
        kind: "EXIT",
        title: `پایان ساخت پروژه‌ی «${project.title}» و ورود به فاز پس از انتشار`,
        reason: reason.trim(),
        expectedOutcome: "درآمد و فروش، معرفی و تبلیغات، نقد و جلسه‌ی دفاع و تصمیم ادامه/توقف در بخش «بعد از ساخت» پیگیری می‌شود.",
      },
    });
    auditMeta = { previousStatus: project.status, launchedAt: launchedAt.toISOString() };
    return { project: { id: project.id, title: project.title, launchedAt } };
  });
  await writeAudit({
    userId,
    action: "project.completed",
    entity: "Project",
    entityId: projectId,
    meta: auditMeta,
    ip,
  });
  return outcome;
}
