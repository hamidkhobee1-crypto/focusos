/**
 * Audit logging — never throws (best-effort), so it never breaks the main flow.
 */

import { db } from "@/lib/db";

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entity?: string;
  entityId?: string;
  meta?: Record<string, unknown>;
  ip?: string;
}

export async function writeAudit(entry: AuditEntry, client?: typeof db | Parameters<Parameters<typeof db.$transaction>[0]>[0]): Promise<void> {
  const store = (client ?? db) as typeof db;
  try {
    await store.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        action: entry.action,
        entity: entry.entity ?? null,
        entityId: entry.entityId ?? null,
        meta: entry.meta ? JSON.stringify(entry.meta) : "{}",
        ip: entry.ip ?? null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write audit log:", error);
  }
}

export interface AuditEventDto {
  id: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  meta: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface AuditPage {
  events: AuditEventDto[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/**
 * Phase E — read side of the audit log. The log was always written but never
 * readable by its owner; this makes the security trail visible, scoped
 * strictly to the requesting user, newest first, with honest hasMore paging
 * (take+1 probe, no extra count query).
 */
export async function listAuditEvents(
  userId: string,
  options: { page?: number; pageSize?: number; action?: string } = {}
): Promise<AuditPage> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 20));
  const rows = await db.auditLog.findMany({
    where: {
      userId,
      ...(options.action ? { action: { startsWith: options.action } } : {}),
    },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
  });
  const hasMore = rows.length > pageSize;
  const events: AuditEventDto[] = (hasMore ? rows.slice(0, pageSize) : rows).map((row) => {
    let meta: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(row.meta) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
    return {
      id: row.id,
      action: row.action,
      entity: row.entity,
      entityId: row.entityId,
      meta,
      ip: row.ip,
      createdAt: row.createdAt.toISOString(),
    };
  });
  return { events, page, pageSize, hasMore };
}
