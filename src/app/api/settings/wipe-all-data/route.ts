// POST /api/settings/wipe-all-data — wave #90 («پاک کردن تمام موارد ایجاد
// شده»). ONE click in the settings danger zone deletes EVERY business row the
// user created — ideas (with scores), projects (with goals/phases/milestones/
// deliverables/launch items/research), tasks (with checklists, dependencies,
// attempts, pauses, focus sessions, time entries), daily plans, experiments,
// risks, decisions, evidence, financial transactions, opportunities (with
// radar analyses), weekly reviews and notifications — in ONE atomic
// transaction, audited (data.wipe_all) with the real per-model counts.
//
// TWO honest ceilings, deliberately different layers:
//  - OUTER: the withApi per-IP durable limiter (key settings:wipe-all,
//    20/hour) — the same coarse gate every mutation route carries; it stops
//    brute spam but can never lock out a NAT-shared office's OTHER users;
//  - INNER (the real ceiling): 2 wipes / hour PER USER, derived from the
//    audit trail itself — the wipe is the one action that must leave a
//    trail, so the trail IS the counter (exact, durable, per-user; a fresh
//    account, a NAT-shared office or a probe never collides with anyone).
//
// What deliberately SURVIVES (named honestly in the UI too): the account
// itself, UserSettings preferences, the audit trail, backup records, push
// subscriptions and AI usage accounting (wiping usage telemetry would
// silently reset the monthly cap — that is a quota exploit, not a cleanup).

import { ApiError, jsonOk, withApi } from "@/lib/api/response";
import { db } from "@/lib/db";
import { wipeAllUserData } from "@/modules/wipe/service";

/** The per-user destructive ceiling: 2 wipes inside any rolling hour. */
const WIPES_PER_HOUR = 2;
const HOUR_MS = 3_600_000;

export const POST = withApi(
  { auth: true, rateLimit: { key: "settings:wipe-all", max: 20, windowMs: HOUR_MS, user: { max: 4, windowMs: HOUR_MS } } },
  async ({ user }) => {
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "برای این عملیات باید وارد سیستم شوید.");
    // The per-user ceiling is read from the audit trail — the wipe is the
    // one action that must leave a trail, so the trail IS the counter.
    const recentWipes = await db.auditLog.count({
      where: {
        userId: user.id,
        action: "data.wipe_all",
        createdAt: { gte: new Date(Date.now() - HOUR_MS) },
      },
    });
    if (recentWipes >= WIPES_PER_HOUR) {
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "سقف این عملیات ۲ بار در ساعت است — برای حفاظت از داده‌هایت کمی بعد تلاش کنید."
      );
    }
    const counts = await wipeAllUserData(user.id);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const touched = Object.values(counts).filter((n) => n > 0).length;
    return jsonOk({
      message:
        total === 0
          ? "هیچ داده‌ای برای پاک‌سازی وجود نداشت — فضای کاری از قبل خالی بود."
          : `پاک‌سازی کامل شد — ${total.toLocaleString("fa-IR")} ردیف در ${touched.toLocaleString("fa-IR")} جدول حذف شد. حساب، تنظیمات، دفتر رخدادها و پشتیبان‌ها دست‌نخورده ماندند.`,
      counts,
    });
  }
);
