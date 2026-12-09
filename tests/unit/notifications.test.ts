// Decision #39 — notification write side: copy builders produce honest
// Persian text with safe in-app links, notifyUser clamps oversized input and
// is best-effort (a broken write must never break the triggering flow).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  ideaMergedNotification,
  ideaScoredNotification,
  notifyUser,
  opportunitySavedNotification,
} from "@/lib/notifications";

let userId: string;
const createdIds: string[] = [];

beforeAll(async () => {
  const user = await db.user.create({
    data: {
      email: `notif-${Date.now()}@focusos.local`,
      name: "Notif Test",
      passwordHash: await hashPassword("Password123"),
      settings: { create: {} },
    },
  });
  userId = user.id;
});

afterAll(async () => {
  // The per-worker DB is disposable, but keep rows tidy anyway.
  await db.notification.deleteMany({ where: { userId } });
});

describe("Persian copy builders (decision #39)", () => {
  it("merge copy names both ideas and keeps the archive promise", () => {
    const copy = ideaMergedNotification("فروشگاه آنلاین", "اپ موبایل فروش");
    expect(copy.type).toBe("IDEA_MERGED");
    expect(copy.title).toContain("ادغام");
    expect(copy.body).toContain("فروشگاه آنلاین");
    expect(copy.body).toContain("اپ موبایل فروش");
    expect(copy.body).toContain("آرشیو");
    expect(copy.linkUrl).toBe("/ideas");
  });

  it("score copy carries the honest final number", () => {
    const copy = ideaScoredNotification("پلتفرم آموزشی", 72);
    expect(copy.type).toBe("IDEA_SCORED");
    expect(copy.body).toContain("72");
    expect(copy.body).toContain("پلتفرم آموزشی");
    expect(copy.linkUrl).toBe("/scoring");
  });

  it("opportunity copy points at the radar page", () => {
    const copy = opportunitySavedNotification("اشتراک ماهانه");
    expect(copy.type).toBe("OPPORTUNITY_SAVED");
    expect(copy.body).toContain("اشتراک ماهانه");
    expect(copy.linkUrl).toBe("/opportunities");
  });
});

describe("notifyUser — best-effort write with clamps", () => {
  it("writes a row whose fields equal the copy", async () => {
    await notifyUser(userId, ideaScoredNotification("ایدهٔ تست", 55));
    const row = await db.notification.findFirst({
      where: { userId, type: "IDEA_SCORED" },
      orderBy: { createdAt: "desc" },
    });
    expect(row).not.toBeNull();
    expect(row?.title).toBe("امتیاز ایده ثبت شد");
    expect(row?.body).toContain("ایدهٔ تست");
    expect(row?.readAt).toBeNull();
    createdIds.push(row!.id);
  });

  it("clamps oversized titles/bodies instead of failing", async () => {
    const long = "خ".repeat(1000);
    await notifyUser(userId, {
      type: "SYSTEM",
      title: long,
      body: long,
    });
    const row = await db.notification.findFirst({
      where: { userId, type: "SYSTEM" },
      orderBy: { createdAt: "desc" },
    });
    expect(row?.title.length).toBeLessThanOrEqual(160);
    expect(row?.body.length).toBeLessThanOrEqual(500);
    expect(row?.body.endsWith("…")).toBe(true);
  });

  it("stores only internal (starting with /) links", async () => {
    await notifyUser(userId, {
      type: "SYSTEM",
      title: "لینک خارجی",
      body: "",
      linkUrl: "https://evil.example.com",
    });
    const row = await db.notification.findFirst({
      where: { userId, title: "لینک خارجی" },
    });
    expect(row?.linkUrl).toBeNull();
  });

  it("never throws when the write is impossible (best-effort contract)", async () => {
    // Empty user id cannot exist — the function must swallow the failure.
    await expect(notifyUser("", { type: "SYSTEM", title: "x", body: "" })).resolves.toBeUndefined();
    await expect(
      notifyUser("nonexistent-user-id", { type: "SYSTEM", title: "x", body: "" })
    ).resolves.toBeUndefined();
  });
});

describe("merge flow produces a bell event (integration of the hook)", () => {
  it("mergeIdeas writes one IDEA_MERGED notification", async () => {
    const { mergeIdeas } = await import("@/modules/ideas/service");
    const ideaA = await db.idea.create({
      data: { userId, title: "ایدهٔ اصلی ادغام", description: "توضیح اصلی" },
    });
    const ideaB = await db.idea.create({
      data: { userId, title: "ایدهٔ ادغام‌شونده", description: "توضیح دوم" },
    });
    const result = await mergeIdeas(userId, ideaA.id, ideaB.id);
    expect(result.fieldsTaken.length).toBeGreaterThanOrEqual(0);
    const row = await db.notification.findFirst({
      where: { userId, type: "IDEA_MERGED" },
      orderBy: { createdAt: "desc" },
    });
    expect(row).not.toBeNull();
    expect(row?.body).toContain("ایدهٔ اصلی ادغام");
    expect(row?.body).toContain("ایدهٔ ادغام‌شونده");
  });
});
