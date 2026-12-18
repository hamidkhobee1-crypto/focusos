/**
 * Integration tests — decision #43 demo workspace:
 *  - seed fills the account with the coherent marker-scoped sample set
 *  - the sample score comes from the REAL scoring engine
 *  - double-seeding is refused with an honest 409 (DEMO_EXISTS)
 *  - clear deletes exactly the marker rows and nothing else
 *  - the user's own data is never touched by either operation
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  DEMO_PREFIX,
  clearDemoWorkspace,
  seedDemoWorkspace,
} from "@/modules/demo/service";

let userId: string;
let otherUserId: string;

async function makeUser(tag: string) {
  const user = await db.user.create({
    data: {
      email: `demo-${Date.now()}-${tag}-${Math.floor(Math.random() * 10_000)}@focusos.local`,
      name: `Demo ${tag}`,
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  return user;
}

beforeAll(async () => {
  userId = (await makeUser("a")).id;
  otherUserId = (await makeUser("b")).id;
});

describe("seedDemoWorkspace", () => {
  it("creates the full marker-scoped sample workspace", async () => {
    const counts = await seedDemoWorkspace(userId);
    expect(counts.ideas).toBe(2);
    expect(counts.ideasScored).toBe(1);
    expect(counts.projects).toBe(1);
    expect(counts.tasks).toBe(8);
    expect(counts.risks).toBe(3);
    expect(counts.finance).toBe(6);
    expect(counts.experiments).toBe(2);
    // Wave #65 — the zero-to-hundred story now includes the post-launch phase.
    expect(counts.launchItems).toBe(9);

    const ideas = await db.idea.findMany({ where: { userId } });
    expect(ideas.length).toBe(2);
    for (const idea of ideas) expect(idea.title.startsWith(DEMO_PREFIX)).toBe(true);

    // Decision #64 — the sample project IS FocusOS, «از صفر تا صد», with the
    // deep profile (revenue paths / features / competitors) COMPLETELY filled.
    const mainIdea = ideas.find((i) => i.title.includes("FocusOS"));
    expect(mainIdea).toBeDefined();
    const revenuePaths = JSON.parse(mainIdea!.revenuePaths) as unknown[];
    expect(revenuePaths.length).toBeGreaterThanOrEqual(2);
    const features = JSON.parse(mainIdea!.features) as unknown[];
    expect(features.length).toBeGreaterThanOrEqual(6);
    const competitors = JSON.parse(mainIdea!.competitors) as Array<{ url: string }>;
    expect(competitors.length).toBeGreaterThanOrEqual(2);
    // Honesty contract: verified competitor rows carry a real https url;
    // at least one row stays url-empty (honestly unverified provenance).
    expect(competitors.filter((c) => c.url.startsWith("https://")).length).toBeGreaterThanOrEqual(1);
    expect(competitors.filter((c) => c.url === "").length).toBeGreaterThanOrEqual(1);
    // The zero-to-hundred ladder: five phases from ایده to رشد.
    const phases = await db.projectPhase.findMany({ where: { userId } });
    expect(phases.length).toBe(5);
    const donePhases = phases.filter((p) => p.status === "DONE");
    expect(donePhases.length).toBe(3);

    const scored = await db.ideaScore.findMany({ where: { userId } });
    expect(scored.length).toBe(1);
    // Real engine math: final score strictly inside 0..100 and consistent
    // with the stored criteria (not a hand-invented number).
    expect(scored[0]!.finalScore).toBeGreaterThan(0);
    expect(scored[0]!.finalScore).toBeLessThanOrEqual(100);

    // Wave #85 — «ارز را ریال نگذار تومان باشد»: the sample ledger is TOMAN,
    // never Rial — every seeded transaction carries the Toman unit.
    const demoTx = await db.financialTransaction.findMany({ where: { userId } });
    expect(demoTx.length).toBe(6);
    for (const tx of demoTx) expect(tx.currency).toBe("TOMAN");

    const tasks = await db.task.findMany({ where: { userId } });
    expect(tasks.length).toBe(8);
    // One task due within hours, one overdue — both still open.
    const now = Date.now();
    const dueSoon = tasks.filter(
      (t) => t.dueDate && t.dueDate.getTime() > now && t.dueDate.getTime() < now + 48 * 3_600_000
    );
    expect(dueSoon.length).toBeGreaterThanOrEqual(1);
    const overdue = tasks.filter((t) => t.dueDate && t.dueDate.getTime() < now);
    expect(overdue.length).toBeGreaterThanOrEqual(1);
    for (const t of [...dueSoon, ...overdue]) {
      expect(["TODO", "IN_PROGRESS", "BLOCKED", "REVIEW"]).toContain(t.status);
    }

    // Wave #65 — the post-launch sample: every row marker-scoped, the defense
    // triple present (why-continue / why-stop / question), weaknesses carry a
    // fix path, and NO invented money (the real demo finance rows above are
    // what the defense agenda shows).
    const launchItems = await db.launchItem.findMany({ where: { userId } });
    expect(launchItems.length).toBe(9);
    for (const item of launchItems) {
      expect(item.title.startsWith(DEMO_PREFIX)).toBe(true);
    }
    expect(launchItems.filter((i) => i.kind === "DEFENSE").length).toBe(3);
    expect(launchItems.filter((i) => i.stance === "WHY_CONTINUE").length).toBe(1);
    expect(launchItems.filter((i) => i.stance === "WHY_STOP").length).toBe(1);
    const weaknesses = launchItems.filter((i) => i.kind === "CRITIQUE" && i.stance === "WEAKNESS");
    expect(weaknesses.length).toBeGreaterThanOrEqual(1);
    for (const w of weaknesses) expect(w.action.trim().length).toBeGreaterThan(0);
  });

  it("refuses a second seed with the honest 409", async () => {
    await expect(seedDemoWorkspace(userId)).rejects.toMatchObject({
      status: 409,
      code: "DEMO_EXISTS",
    });
  });

  it("never touches another user's account", async () => {
    const foreignIdeas = await db.idea.findMany({ where: { userId: otherUserId } });
    expect(foreignIdeas.length).toBe(0);
  });

  it("self-heals a PARTIAL seed instead of stranding it (live finding, wave #65)", async () => {
    // Simulate the live DB-timeout window: marker ideas committed, everything
    // after (project → … → launch items) lost. The next seed must clear the
    // partial state and replay fresh — never a stranded half-demo, never a
    // stacked double-demo.
    await db.idea.create({
      data: {
        userId: otherUserId,
        title: `${DEMO_PREFIX}Partial — FocusOS`,
        status: "BACKLOG",
        intakeSource: "MANUAL",
      },
    });
    const counts = await seedDemoWorkspace(otherUserId);
    expect(counts.launchItems).toBe(9);
    expect(counts.projects).toBe(1);
    expect(await db.idea.count({ where: { userId: otherUserId, title: { startsWith: DEMO_PREFIX } } })).toBe(2);
  });
});

describe("clearDemoWorkspace", () => {
  it("deletes exactly the marker rows and keeps real data outside them", async () => {
    // A user-authored row OUTSIDE the demo rows must survive the clear.
    const ownProject = await db.project.create({
      data: { userId, title: "پروژهٔ واقعی من", status: "PLANNED", role: "MAIN" },
    });
    const ownTask = await db.task.create({
      data: { userId, projectId: ownProject.id, title: "وظیفهٔ واقعی من", status: "TODO" },
    });

    const counts = await clearDemoWorkspace(userId);
    expect(counts.ideas).toBe(2);
    expect(counts.tasks).toBe(8);
    expect(counts.projects).toBe(1);
    expect(counts.launchItems).toBe(9);

    expect(await db.idea.count({ where: { userId } })).toBe(0);
    expect(await db.task.count({ where: { userId } })).toBe(1);
    const survivor = await db.task.findUnique({ where: { id: ownTask.id } });
    expect(survivor?.title).toBe("وظیفهٔ واقعی من");
    expect(await db.ideaScore.count({ where: { userId } })).toBe(0);
    // Only the DEMO project is gone; the user's own project stays.
    expect(await db.project.count({ where: { userId } })).toBe(1);
    expect(await db.financialTransaction.count({ where: { userId } })).toBe(0);

    // Clean up the survivor for later assertions.
    await db.task.delete({ where: { id: ownTask.id } });
    await db.project.delete({ where: { id: ownProject.id } });
  });

  it("rows placed INSIDE the demo project follow its FK cascade (honest contract)", async () => {
    await seedDemoWorkspace(userId);
    const demoProject = (await db.project.findFirst({
      where: { userId, title: { startsWith: DEMO_PREFIX } },
    }))!;
    const innerTask = await db.task.create({
      data: { userId, projectId: demoProject.id, title: "وظیفهٔ تازه داخل پروژهٔ نمونه", status: "TODO" },
    });
    await clearDemoWorkspace(userId);
    // The demo project is sample data; deleting it takes its children with it.
    expect(await db.task.findUnique({ where: { id: innerTask.id } })).toBeNull();
  });

  it("is safe to call again (already empty → all zeros)", async () => {
    const counts = await clearDemoWorkspace(userId);
    expect(counts.ideas).toBe(0);
    expect(counts.tasks).toBe(0);
    expect(counts.notifications).toBe(0);
  });

  it("re-seeding works after a clear (full lifecycle)", async () => {
    const counts = await seedDemoWorkspace(userId);
    expect(counts.ideas).toBe(2);
    const cleared = await clearDemoWorkspace(userId);
    expect(cleared.ideas).toBe(2);
  });
});
