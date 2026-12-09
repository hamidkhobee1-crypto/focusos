/**
 * Backup & restore service.
 *  - exportBackup: full user-owned dataset as JSON (no password hashes, no
 *    audit logs), sha256 checksum + BackupRecord row.
 *  - exportCsv: per-entity CSV (tasks | time-entries | ideas).
 *  - restoreBackup: validated import that only ADDS missing records owned by
 *    the restoring user (no overwrite, no cross-user injection), executed in
 *    one transaction.
 *
 * Ownership note: most models carry userId directly; taskDependencies (owner =
 * parent task) and dailyPlanItems (owner = parent plan) are exported with a
 * nested where and, on restore, accepted only when their parent belongs to
 * the restoring user.
 */

import { db } from "@/lib/db";
import { ApiError } from "@/lib/api/api-error";
import { writeAudit } from "@/lib/audit";

const BACKUP_VERSION = 1;

/** Collections whose rows carry userId directly (import order matters for FKs). */
const DIRECT_COLLECTIONS = [
  "ideas",
  "ideaScores",
  "projects",
  "projectGoals",
  "projectMilestones",
  "projectPhases",
  "tasks",
  "taskChecklists",
  "timeEntries",
  "focusSessions",
  "dailyPlans",
  "evidence",
  "experiments",
  "risks",
  "financialTransactions",
  "decisions",
  "weeklyReviews",
  "opportunities",
  // Decision #39/#40 — in-app notifications and radar analysis history are
  // user-owned data too: the full backup covers EVERY section.
  "notifications",
  "radarAnalyses",
] as const;

const INDIRECT_COLLECTIONS = ["taskDependencies", "dailyPlanItems"] as const;

const DELEGATES: Record<string, string> = {
  ideas: "idea",
  ideaScores: "ideaScore",
  projects: "project",
  projectGoals: "projectGoal",
  projectMilestones: "projectMilestone",
  projectPhases: "projectPhase",
  tasks: "task",
  taskDependencies: "taskDependency",
  taskChecklists: "taskChecklist",
  timeEntries: "timeEntry",
  focusSessions: "focusSession",
  dailyPlans: "dailyPlan",
  dailyPlanItems: "dailyPlanItem",
  evidence: "evidence",
  experiments: "experiment",
  risks: "risk",
  financialTransactions: "financialTransaction",
  decisions: "decision",
  weeklyReviews: "weeklyReview",
  opportunities: "opportunity",
  notifications: "notification",
  radarAnalyses: "radarAnalysis",
};

type Delegate = {
  findMany: (args: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
  createMany: (args: { data: Record<string, unknown>[] }) => Promise<{ count: number }>;
};

/**
 * Phase H — restore cost used to be O(total user data): for every collection
 * in the backup the whole user id-set was loaded just to dedupe. The reads are
 * now bounded by the backup itself: only the incoming ids are probed, in
 * chunks small enough for SQLite variable limits. Semantics are unchanged —
 * additive import, ownership-checked, one transaction.
 */
const DEDUPE_CHUNK = 400;

function uniqIds(rows: Record<string, unknown>[]): string[] {
  return [...new Set(rows.map((r) => r.id).filter((v): v is string => typeof v === "string" && v.length > 0))];
}

async function findExistingIds(
  delegate: Delegate,
  where: Record<string, unknown>,
  ids: string[]
): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let i = 0; i < ids.length; i += DEDUPE_CHUNK) {
    const chunk = ids.slice(i, i + DEDUPE_CHUNK);
    const rows = await delegate.findMany({ where: { ...where, id: { in: chunk } }, select: { id: true } });
    for (const row of rows) existing.add(row.id as string);
  }
  return existing;
}

function delegateOf(client: unknown, name: string): Delegate {
  return (client as Record<string, Delegate>)[name];
}

async function sha256Hex(content: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function exportBackup(userId: string) {
  const direct = await Promise.all(
    DIRECT_COLLECTIONS.map((c) => delegateOf(db, DELEGATES[c]).findMany({ where: { userId } }))
  );
  const indirect = await Promise.all([
    delegateOf(db, "taskDependency").findMany({ where: { task: { userId } } }),
    delegateOf(db, "dailyPlanItem").findMany({ where: { plan: { userId } } }),
  ]);

  const data: Record<string, unknown> = {
    focusos: true,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
  };
  DIRECT_COLLECTIONS.forEach((c, i) => {
    data[c] = direct[i];
  });
  INDIRECT_COLLECTIONS.forEach((c, i) => {
    data[c] = indirect[i];
  });

  const json = JSON.stringify(data, null, 2);
  const checksum = await sha256Hex(json);
  const record = await db.backupRecord.create({
    data: {
      userId,
      kind: "EXPORT_JSON",
      sizeBytes: new TextEncoder().encode(json).length,
      checksum,
      note: `v${BACKUP_VERSION}`,
    },
  });
  await writeAudit({ userId, action: "backup.exported", entity: "BackupRecord", entityId: record.id });
  return { json, checksum, record };
}

export async function listBackups(userId: string) {
  return db.backupRecord.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, kind: true, sizeBytes: true, checksum: true, note: true, createdAt: true },
  });
}

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const lines = [headers.join(",")];
  for (const row of rows) lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  return lines.join("\n") + "\n";
}

export type CsvEntity = "tasks" | "time-entries" | "ideas";

export async function exportCsv(userId: string, entity: CsvEntity): Promise<string> {
  if (entity === "tasks") {
    const rows = await db.task.findMany({
      where: { userId },
      select: {
        id: true, projectId: true, title: true, priority: true, status: true,
        estimatedMinutes: true, actualMinutes: true, dueDate: true, completedAt: true,
        createdAt: true,
      },
    });
    return toCsv(
      ["id", "projectId", "title", "priority", "status", "estimatedMinutes", "actualMinutes", "dueDate", "completedAt", "createdAt"],
      rows.map((r) => ({
        ...r,
        dueDate: r.dueDate?.toISOString() ?? "",
        completedAt: r.completedAt?.toISOString() ?? "",
        createdAt: r.createdAt.toISOString(),
      }))
    );
  }
  if (entity === "time-entries") {
    const rows = await db.timeEntry.findMany({
      where: { userId },
      select: {
        id: true, taskId: true, projectId: true, minutes: true, source: true,
        startedAt: true, endedAt: true, note: true,
      },
    });
    return toCsv(
      ["id", "taskId", "projectId", "minutes", "source", "startedAt", "endedAt", "note"],
      rows.map((r) => ({ ...r, startedAt: r.startedAt.toISOString(), endedAt: r.endedAt?.toISOString() ?? "" }))
    );
  }
  const rows = await db.idea.findMany({
    where: { userId },
    select: { id: true, title: true, category: true, status: true, createdAt: true },
  });
  return toCsv(
    ["id", "title", "category", "status", "createdAt"],
    rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
  );
}

interface RestorePayload {
  focusos: boolean;
  version: number;
  [key: string]: unknown;
}

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";
}

const DATE_FIELDS = new Set([
  "createdAt", "updatedAt", "dueDate", "startDate", "completedAt", "startedAt",
  "endedAt", "reviewDeadline", "activatedAt", "evaluateAt", "reviewedAt",
  "targetDate", "occurredAt", "intakeConfirmedAt", "profileCompletedAt",
]);

/** JSON turns Date fields into ISO strings — Prisma createMany needs Date objects. */
function coerceRowDates(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const key of Object.keys(out)) {
    if (!DATE_FIELDS.has(key)) continue;
    const v = out[key];
    if (typeof v === "string" && v.length > 0 && !Number.isNaN(Date.parse(v))) {
      out[key] = new Date(v);
    }
  }
  return out;
}

export async function restoreBackup(userId: string, raw: unknown, ip?: string) {
  if (typeof raw !== "object" || raw === null) {
    throw new ApiError(400, "BACKUP_INVALID", "فایل پشتیبان معتبر نیست.");
  }
  const data = raw as RestorePayload;
  if (data.focusos !== true || typeof data.version !== "number") {
    throw new ApiError(400, "BACKUP_INVALID", "این فایل یک پشتیبان FocusOS نیست.");
  }
  if (data.version > BACKUP_VERSION) {
    throw new ApiError(400, "BACKUP_VERSION", "نسخه‌ی پشتیبان جدیدتر از نسخه‌ی فعلی است.");
  }

  const summary: Record<string, number> = {};
  await db.$transaction(async (tx) => {
    for (const name of DIRECT_COLLECTIONS) {
      const rows = data[name];
      if (!Array.isArray(rows)) continue;
      // Ownership filter first: only rows that claim the restoring user and
      // carry a real id. Empty result → no read at all (was a full id scan).
      const candidates = rows.filter(
        (r) => isRow(r) && (r as { userId?: unknown }).userId === userId
      );
      if (candidates.length === 0) continue;
      // Phase H: probe only the incoming ids (bounded by backup size,
      // chunked) instead of loading every id the user owns in this collection.
      const existing = await findExistingIds(delegateOf(tx, DELEGATES[name]), { userId }, uniqIds(candidates));
      const owned = candidates
        .filter((r) => !existing.has((r as { id: string }).id))
        .map((r) => coerceRowDates(r));
      if (owned.length === 0) continue;
      // radarAnalyses may carry an ideaId — keep the link only when it is
      // provably resolvable (restored in this backup or already owned);
      // otherwise SetNull semantics apply (row kept, link dropped honestly).
      if (name === "radarAnalyses" && owned.length > 0) {
        const claimed = [...new Set(
          owned.map((r) => r.ideaId).filter((v): v is string => typeof v === "string" && v.length > 0)
        )];
        const backupIdeaIds = new Set(
          uniqIds((Array.isArray(data.ideas) ? data.ideas : []).filter(isRow))
        );
        const resolvable = claimed.length
          ? await findExistingIds(delegateOf(tx, "idea"), { userId }, claimed)
          : new Set<string>();
        for (const r of owned) {
          if (
            typeof r.ideaId === "string" &&
            r.ideaId.length > 0 &&
            !resolvable.has(r.ideaId) &&
            !backupIdeaIds.has(r.ideaId)
          ) {
            r.ideaId = null;
          }
        }
      }
      // NOTE: the LibSQL driver adapter does not support createMany(skipDuplicates) —
      // dedup happens above via the bounded existing-id probe.
      const res = await delegateOf(tx, DELEGATES[name]).createMany({ data: owned });
      summary[name] = res.count;
    }
    // indirect ownership: parent must belong to the user — and only the
    // parents referenced in the backup are ever loaded (Phase H bounding).
    const depRows = (Array.isArray(data.taskDependencies) ? data.taskDependencies : []).filter(isRow);
    if (depRows.length > 0) {
      const ownedTaskIds = await findExistingIds(
        delegateOf(tx, "task"),
        { userId },
        uniqIds(depRows.map((r) => ({ id: r.taskId })))
      );
      const candidateDeps = depRows.filter((r) => ownedTaskIds.has(r.taskId as string));
      const existingDeps = await findExistingIds(
        delegateOf(tx, "taskDependency"),
        // relation filter = my deps only, without loading the whole task list
        { task: { userId } },
        uniqIds(candidateDeps)
      );
      const depOwned = candidateDeps
        .filter((r) => !existingDeps.has(r.id as string))
        .map((r) => coerceRowDates(r));
      if (depOwned.length > 0) {
        const res = await delegateOf(tx, "taskDependency").createMany({ data: depOwned });
        summary.taskDependencies = res.count;
      }
    }
    const itemRows = (Array.isArray(data.dailyPlanItems) ? data.dailyPlanItems : []).filter(isRow);
    if (itemRows.length > 0) {
      const ownedPlanIds = await findExistingIds(
        delegateOf(tx, "dailyPlan"),
        { userId },
        uniqIds(itemRows.map((r) => ({ id: r.planId })))
      );
      const candidateItems = itemRows.filter((r) => ownedPlanIds.has(r.planId as string));
      const existingItems = await findExistingIds(
        delegateOf(tx, "dailyPlanItem"),
        { plan: { userId } },
        uniqIds(candidateItems)
      );
      const itemOwned = candidateItems
        .filter((r) => !existingItems.has(r.id as string))
        .map((r) => coerceRowDates(r));
      if (itemOwned.length > 0) {
        const res = await delegateOf(tx, "dailyPlanItem").createMany({ data: itemOwned });
        summary.dailyPlanItems = res.count;
      }
    }
  });

  await writeAudit({
    userId,
    action: "backup.restored",
    entity: "User",
    entityId: userId,
    meta: { summary },
    ip,
  });
  return { restored: summary };
}
