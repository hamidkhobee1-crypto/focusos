/**
 * Integration — P1-W4 wave 0.33.0, the structured customer feedback loop is
 * finally wired into the project defense session (getLaunchOverview).
 *
 * Honesty pins:
 * - the loop counts ONLY real CustomerFeedback rows read through the
 *   customers' REAL attribution paths: customers attributed to the project
 *   itself, and customers of opportunities related to the project's idea.
 *   A customer attributed to an unrelated opportunity (same user!) never
 *   leaks in — attribution is the only path, not ownership;
 * - a foreign user still answers 404 — the new block shares the old guard;
 * - an empty loop honestly reports zeros — never a placeholder;
 * - the aggregation is derived, never stored: the same rows always produce
 *   the same numbers, and `recent` is the newest rows in a fixed order.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { getLaunchOverview } from "@/modules/projects/launch";

let userA: { id: string };
let userB: { id: string };
let projectId: string;
let ideaId: string;
let linkedOppId: string;
const stamp = Date.now();

async function makeUser(tag: string) {
  return db.user.create({
    data: {
      email: `launch-loop-${stamp}-${tag}-${Math.floor(Math.random() * 10_000)}@focusos.local`,
      name: `LaunchLoop ${tag}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
}

beforeAll(async () => {
  userA = await makeUser("A");
  userB = await makeUser("B");

  const idea = await db.idea.create({
    data: { userId: userA.id, title: `ایدهٔ حلقهٔ بازخورد ${stamp}`, status: "VALIDATED" },
  });
  ideaId = idea.id;

  const project = await db.project.create({
    data: {
      userId: userA.id,
      ideaId,
      title: "پروژهٔ جلسهٔ دفاع",
      status: "COMPLETED",
      role: "MAIN",
      launchedAt: new Date(),
    },
  });
  projectId = project.id;

  // Path 1 — the opportunity related to the project's idea, with two customers.
  const linkedOpp = await db.opportunity.create({
    data: { userId: userA.id, title: "فرصت متصل به ایده", relatedIdeaId: ideaId },
  });
  linkedOppId = linkedOpp.id;
  const oppCustomer = await db.customer.create({
    data: { userId: userA.id, displayName: "مشتری فرصت", opportunityId: linkedOppId },
  });
  await db.customerFeedback.create({
    data: {
      userId: userA.id,
      customerId: oppCustomer.id,
      summary: "قیمت برایم بالا بود ولی وقت‌سنجی واقعاً کار کرد",
      changeProposal: "پلن ارزان‌تر برای شروع اضافه کنیم",
      occurredAt: new Date("2026-12-20T10:00:00Z"),
    },
  });
  await db.customerFeedback.create({
    data: {
      userId: userA.id,
      customerId: oppCustomer.id,
      summary: "پیام اولیه گنگ بود",
      changeProposal: "",
    },
  });

  // Path 2 — a customer attributed directly to the project.
  const projectCustomer = await db.customer.create({
    data: { userId: userA.id, displayName: "مشتری مستقیم پروژه", projectId },
  });
  await db.customerFeedback.create({
    data: {
      userId: userA.id,
      customerId: projectCustomer.id,
      summary: "خواستم بگویم جلسهٔ آموزش اول واقعاً لازم بود",
      changeProposal: "راهنمای صوتی برای قدم اول",
    },
  });

  // The honest negative — same user, but the customer's opportunity has NO
  // link to the project or its idea: this feedback must never be counted.
  const unrelatedOpp = await db.opportunity.create({
    data: { userId: userA.id, title: "فرصت بی‌ربط" },
  });
  const strangerCustomer = await db.customer.create({
    data: { userId: userA.id, displayName: "مشتری بی‌ربط", opportunityId: unrelatedOpp.id },
  });
  await db.customerFeedback.create({
    data: { userId: userA.id, customerId: strangerCustomer.id, summary: "این نباید شمرده شود" },
  });

  // And a whole other user's loop — ownership is the outer wall.
  const bOpp = await db.opportunity.create({ data: { userId: userB.id, title: "فرصت بیگانه" } });
  const bCustomer = await db.customer.create({
    data: { userId: userB.id, displayName: "مشتری بیگانه", opportunityId: bOpp.id },
  });
  await db.customerFeedback.create({
    data: { userId: userB.id, customerId: bCustomer.id, summary: "بازخورد بیگانه" },
  });
});

describe("getLaunchOverview — حلقهٔ بازخورد در جلسهٔ دفاع (0.33.0)", () => {
  it("counts only the real attribution paths: idea-opportunity customers + project customers", async () => {
    const { customerFeedback } = await getLaunchOverview(userA.id, projectId);
    expect(customerFeedback.total).toBe(3);
    expect(customerFeedback.withChangeProposal).toBe(2);
  });

  it("recent carries the newest rows first with real customer names and opportunity titles", async () => {
    const { customerFeedback } = await getLaunchOverview(userA.id, projectId);
    expect(customerFeedback.recent.length).toBe(3);
    // desc by createdAt — the project-attributed row was created last
    expect(customerFeedback.recent[0].customerName).toBe("مشتری مستقیم پروژه");
    expect(customerFeedback.recent.some((f) => f.opportunityTitle === "فرصت متصل به ایده")).toBe(true);
    expect(customerFeedback.recent.some((f) => f.summary === "قیمت برایم بالا بود ولی وقت‌سنجی واقعاً کار کرد")).toBe(true);
    // occurredAt survives the round trip as the user-entered conversation date
    const withOccurred = customerFeedback.recent.find((f) => f.occurredAt !== null);
    expect(withOccurred?.occurredAt).toBe("2026-12-20T10:00:00.000Z");
  });

  it("the unrelated same-user opportunity never leaks into the count", async () => {
    const { customerFeedback } = await getLaunchOverview(userA.id, projectId);
    expect(customerFeedback.recent.some((f) => f.customerName === "مشتری بی‌ربط")).toBe(false);
    expect(customerFeedback.recent.some((f) => f.customerName === "مشتری بیگانه")).toBe(false);
  });

  it("an empty loop honestly reports zeros — nothing invented", async () => {
    const emptyProject = await db.project.create({
      data: { userId: userB.id, title: "پروژهٔ بی‌بازخورد", status: "COMPLETED", role: "MAIN", launchedAt: new Date() },
    });
    const { customerFeedback } = await getLaunchOverview(userB.id, emptyProject.id);
    expect(customerFeedback.total).toBe(0);
    expect(customerFeedback.withChangeProposal).toBe(0);
    expect(customerFeedback.recent).toEqual([]);
  });

  it("the old owner guard still holds — a foreign user gets 404", async () => {
    await expect(getLaunchOverview(userB.id, projectId)).rejects.toMatchObject({
      status: 404,
      code: "PROJECT_NOT_FOUND",
    });
  });

  it("deleting the project-idea link honestly shrinks the loop (derived, not stored)", async () => {
    await db.opportunity.update({ where: { id: linkedOppId }, data: { relatedIdeaId: null } });
    const { customerFeedback } = await getLaunchOverview(userA.id, projectId);
    expect(customerFeedback.total).toBe(1);
    // restore — the test leaves no side effects for other suites
    await db.opportunity.update({ where: { id: linkedOppId }, data: { relatedIdeaId: ideaId } });
  });
});
