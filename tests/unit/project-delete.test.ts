/**
 * Decision #25 — hard project delete. The service must run the explicit
 * TimeEntry cleanup BEFORE the cascading project delete inside ONE
 * transaction, and audit the deletion with cascade evidence afterwards.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbMock, txMock, writeAuditMock } = vi.hoisted(() => {
  const timeEntryDeleteMany = vi.fn();
  const projectDelete = vi.fn();
  const transaction = vi.fn();
  const tx = {
    timeEntry: { deleteMany: timeEntryDeleteMany },
    project: { delete: projectDelete },
  };
  const db = {
    project: { findFirst: vi.fn() },
    task: { count: vi.fn() },
    evidence: { count: vi.fn() },
    risk: { count: vi.fn() },
    $transaction: transaction.mockImplementation(
      (fn: (tx: unknown) => Promise<unknown>) => fn(tx)
    ),
  };
  return {
    txMock: tx,
    dbMock: db,
    writeAuditMock: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/audit", () => ({ writeAudit: writeAuditMock }));
vi.mock("@/lib/api/response", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

import { deleteProject } from "@/modules/projects/service";

describe("deleteProject (decision #25)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.$transaction.mockImplementation(
      (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)
    );
    dbMock.task.count.mockResolvedValue(3);
    dbMock.evidence.count.mockResolvedValue(1);
    dbMock.risk.count.mockResolvedValue(2);
    txMock.timeEntry.deleteMany.mockResolvedValue({ count: 2 });
    txMock.project.delete.mockResolvedValue({ id: "p1" });
    writeAuditMock.mockResolvedValue(undefined);
  });

  it("deletes transactionally: TimeEntry cleanup first, then the cascading delete", async () => {
    dbMock.project.findFirst.mockResolvedValue({
      id: "p1",
      title: "پروژه کیف دست‌دوز",
      status: "PLANNED",
    });

    const result = await deleteProject("user-1", "p1", "10.0.0.1");

    expect(dbMock.$transaction).toHaveBeenCalledTimes(1);
    expect(txMock.timeEntry.deleteMany).toHaveBeenCalledWith({ where: { projectId: "p1" } });
    expect(txMock.project.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
    expect(result).toEqual({ id: "p1", cascade: { tasks: 3, evidence: 1, risks: 2 } });
  });

  it("audits project.deleted with the title and cascade counts AFTER commit", async () => {
    dbMock.project.findFirst.mockResolvedValue({
      id: "p1",
      title: "پروژه کیف دست‌دوز",
      status: "ACTIVE",
    });

    await deleteProject("user-1", "p1");

    expect(writeAuditMock).toHaveBeenCalledTimes(1);
    expect(writeAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        action: "project.deleted",
        entity: "Project",
        entityId: "p1",
        meta: expect.objectContaining({
          title: "پروژه کیف دست‌دوز",
          status: "ACTIVE",
          cascade: { tasks: 3, evidence: 1, risks: 2 },
        }),
      })
    );
    const transactionOrder = dbMock.$transaction.mock.invocationCallOrder[0];
    const auditOrder = writeAuditMock.mock.invocationCallOrder[0];
    expect(transactionOrder).toBeLessThan(auditOrder);
  });

  it("refuses with PROJECT_NOT_FOUND when the project is not owned", async () => {
    dbMock.project.findFirst.mockResolvedValue(null);

    await expect(deleteProject("user-1", "someone-else")).rejects.toMatchObject({
      status: 404,
      code: "PROJECT_NOT_FOUND",
    });
    expect(dbMock.$transaction).not.toHaveBeenCalled();
    expect(txMock.project.delete).not.toHaveBeenCalled();
    expect(writeAuditMock).not.toHaveBeenCalled();
  });
});
