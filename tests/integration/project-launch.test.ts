/**
 * Integration tests — wave #65 «بعد از ساخت» (post-launch):
 *  - completeProject is the ONLY code path to status "COMPLETED": the reason
 *    is mandatory and journaled as Decision(kind EXIT), launchedAt is set
 *  - COMPLETED releases the gatekeeper primary slot (by design)
 *  - launch item CRUD is owner-scoped, stance-kind pairs are validated on
 *    create AND on merged PATCH results
 *  - getLaunchOverview aggregates ONLY real ledger numbers (tasks / finance
 *    via the six-way engine / evidence / risks) and counts unanswered
 *    weakness/stop/question items loudly — never an invented metric
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { activateProject, completeProject } from "@/modules/projects/gatekeeper";
import {
  createLaunchItem,
  deleteLaunchItem,
  getLaunchOverview,
  updateLaunchItem,
} from "@/modules/projects/launch";

let userA: { id: string };
let userB: { id: string };

async function makeUser(tag: string) {
  return db.user.create({
    data: {
      email: `launch-${Date.now()}-${tag}-${Math.floor(Math.random() * 10_000)}@focusos.local`,
      name: `Launch ${tag}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");
});

describe("completeProject (پایان ساخت)", () => {
  it("marks the main project COMPLETED with launchedAt + Decision(kind EXIT)", async () => {
    const project = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ ساخت", status: "ACTIVE", role: "MAIN" },
    });
    const result = await completeProject(
      userA.id,
      project.id,
      "مستندات کامل شد و نسخهٔ عمومی منتشر شد"
    );
    expect(result.project.launchedAt).not.toBeNull();
    const row = await db.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(row.status).toBe("COMPLETED");
    expect(row.launchedAt).not.toBeNull();
    const decision = await db.decision.findFirst({ where: { projectId: project.id } });
    expect(decision?.kind).toBe("EXIT");
    expect(decision?.title).toContain("پایان ساخت");
    expect(decision?.reason).toContain("مستندات");
  });

  it("rejects a too-short reason, then a second completion (409)", async () => {
    const project = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ دوم", status: "PLANNED", role: "MAIN" },
    });
    await expect(
      completeProject(userA.id, project.id, "abcd")
    ).rejects.toMatchObject({ status: 400, code: "REASON_REQUIRED" });
    await completeProject(userA.id, project.id, "دلیل واقعی و کامل برای پایان ساخت");
    await expect(
      completeProject(userA.id, project.id, "دلیل واقعی و کامل برای پایان ساخت")
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_COMPLETED" });
  });

  it("404s a foreign project and refuses RESEARCH role", async () => {
    const foreign = await db.project.create({
      data: { userId: userB.id, title: "پروژهٔ بیگانه", status: "ACTIVE", role: "MAIN" },
    });
    await expect(
      completeProject(userA.id, foreign.id, "دلیل واقعی و کامل")
    ).rejects.toMatchObject({ status: 404, code: "PROJECT_NOT_FOUND" });

    const research = await db.project.create({
      data: { userId: userB.id, title: "تحقیق بازار", status: "RESEARCH", role: "RESEARCH" },
    });
    await expect(
      completeProject(userB.id, research.id, "دلیل واقعی و کامل")
    ).rejects.toMatchObject({ status: 400, code: "ROLE_MISMATCH" });
  });

  it("frees the primary slot — the next project activates without a switch", async () => {
    const next = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ بعدی", status: "PLANNED", role: "MAIN" },
    });
    const result = await activateProject(userA.id, next.id, false);
    expect(result.pausedProject).toBeNull();
  });
});

describe("launch items («بعد از ساخت»)", () => {
  let projectId: string;

  beforeAll(async () => {
    projectId = (
      await db.project.create({
        data: { userId: userA.id, title: "پروژهٔ پس از انتشار", status: "COMPLETED", role: "MAIN", launchedAt: new Date() },
      })
    ).id;
    // Real ledger rows — the overview must reflect exactly these, no more.
    await db.task.create({ data: { userId: userA.id, projectId, title: "وظیفهٔ تمام‌شده", status: "DONE" } });
    await db.task.create({ data: { userId: userA.id, projectId, title: "وظیفهٔ باز", status: "TODO" } });
    await db.financialTransaction.create({
      data: { userId: userA.id, projectId, type: "INCOME", kind: "ACTUAL", status: "COMPLETED", amount: 30_000_000, currency: "IRR", category: "فروش", description: "اولین فروش واقعی", occurredAt: new Date(), source: "" },
    });
    await db.financialTransaction.create({
      data: { userId: userA.id, projectId, type: "EXPENSE", kind: "ACTUAL", status: "COMPLETED", amount: 8_000_000, currency: "IRR", category: "زیرساخت", description: "دامنه", occurredAt: new Date(), source: "" },
    });
    await db.evidence.create({ data: { userId: userA.id, projectId, type: "NOTE", title: "شاهد اجرا", content: "" } });
    await db.risk.create({ data: { userId: userA.id, projectId, title: "ریسک باز", probability: 3, impact: 4, status: "OPEN", mitigation: "", contingency: "", description: "" } });
  });

  it("create + overview returns ledger-only stats (nothing invented)", async () => {
    await createLaunchItem(userA.id, projectId, {
      kind: "MARKETING",
      stance: "",
      title: "کمپین معرفی",
      detail: "",
      action: "دو کانال واقعی",
    });
    const { items, stats } = await getLaunchOverview(userA.id, projectId);
    expect(items.length).toBe(1);
    expect(stats.tasksDone).toBe(1);
    expect(stats.tasksTotal).toBe(2);
    expect(stats.evidenceCount).toBe(1);
    expect(stats.openRisks).toBe(1);
    expect(stats.receivedRevenue).toBe(30_000_000);
    expect(stats.actualExpenses).toBe(8_000_000);
    expect(stats.netProfit).toBe(22_000_000);
    expect(stats.unanswered).toBe(0);
  });

  it("counts unanswered weakness items loudly — and answers clear the flag", async () => {
    await createLaunchItem(userA.id, projectId, {
      kind: "CRITIQUE",
      stance: "WEAKNESS",
      title: "ضعف بی‌پاسخ",
      detail: "",
      action: "",
    });
    const { stats } = await getLaunchOverview(userA.id, projectId);
    expect(stats.unanswered).toBe(1);

    const item = (await db.launchItem.findFirst({
      where: { projectId, title: { contains: "ضعف بی‌پاسخ" } },
    }))!;
    await updateLaunchItem(userA.id, projectId, item.id, { action: "راه رفع عیب ثبت شد" });
    const after = await getLaunchOverview(userA.id, projectId);
    expect(after.stats.unanswered).toBe(0);
  });

  it("PATCH re-validates the merged kind/stance pair", async () => {
    const item = await createLaunchItem(userA.id, projectId, {
      kind: "ROADMAP",
      stance: "",
      title: "قدم بعدی",
      detail: "",
      action: "",
    });
    await expect(
      updateLaunchItem(userA.id, projectId, item.id, { kind: "CRITIQUE", stance: "GENIUS" })
    ).rejects.toMatchObject({ status: 400 });
    // a legal stance transition is fine
    await expect(
      updateLaunchItem(userA.id, projectId, item.id, { kind: "DEFENSE", stance: "WHY_STOP" })
    ).resolves.toBeDefined();
    const toggled = await updateLaunchItem(userA.id, projectId, item.id, { status: "DONE" });
    expect(toggled.status).toBe("DONE");
  });

  it("404s a foreign user on create and delete (owner-scoped)", async () => {
    await expect(
      createLaunchItem(userB.id, projectId, { kind: "SALES", stance: "", title: "اقدام بیگانه", detail: "", action: "" })
    ).rejects.toMatchObject({ status: 404, code: "PROJECT_NOT_FOUND" });
    const item = (await db.launchItem.findFirst({ where: { projectId } }))!;
    await expect(deleteLaunchItem(userB.id, projectId, item.id)).rejects.toMatchObject({
      status: 404,
      code: "LAUNCH_ITEM_NOT_FOUND",
    });
    await expect(deleteLaunchItem(userA.id, projectId, "missing-id")).rejects.toMatchObject({
      status: 404,
      code: "LAUNCH_ITEM_NOT_FOUND",
    });
  });

  it("deleting the project cascades its launch items (FK cascade)", async () => {
    const temp = await db.project.create({
      data: { userId: userA.id, title: "پروژهٔ موقت", status: "PLANNED", role: "MAIN" },
    });
    await createLaunchItem(userA.id, temp.id, { kind: "SALES", stance: "", title: "اقدام موقت", detail: "", action: "" });
    await db.project.delete({ where: { id: temp.id } });
    expect(await db.launchItem.count({ where: { projectId: temp.id } })).toBe(0);
  });
});
