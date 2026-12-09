/**
 * Reports trends (decision #40) — the professional chart layer's data source.
 * All series are computed from the user's OWN records with the SAME day/week
 * definitions as the reports module (Asia/Tehran by default, Saturday-start
 * week). Nothing is fabricated: days/weeks without data are honestly 0.
 */

import { db } from "@/lib/db";
import { addDays, dayStringInTz, startOfDayInTz, weekStartString } from "@/lib/time";

export interface TrendPoint {
  /** yyyy-mm-dd (day key) or the week's Saturday key. */
  key: string;
  /** Persian short label for the axis. */
  label: string;
  income: number;
  expense: number;
  focusMinutes: number;
  completedTasks: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
void DAY_MS;

/** Iranian-locale weekday short name for a yyyy-mm-dd key (cache-friendly). */
function weekdayLabelFa(key: string): string {
  // key is a calendar date in the target tz; construct at noon UTC to avoid DST edges.
  const d = new Date(`${key}T12:00:00Z`);
  const s = new Intl.DateTimeFormat("fa-IR", { weekday: "short", timeZone: "UTC" }).format(d);
  const day = new Intl.DateTimeFormat("fa-IR", { day: "numeric", timeZone: "UTC" }).format(d);
  return `${s} ${day}`;
}

function weekLabelFa(key: string): string {
  const d = new Date(`${key}T12:00:00Z`);
  return `هفتهٔ ${new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "short", timeZone: "UTC" }).format(d)}`;
}

export interface TrendsResult {
  generatedAt: string;
  timezone: string;
  /** Last 14 days — focus minutes per day (0 when none). */
  focusDaily: { key: string; label: string; minutes: number }[];
  /** Last 8 weeks — income vs expense (integer minor units, 0 when none). */
  financeWeekly: { key: string; label: string; income: number; expense: number }[];
  /** Last 6 weeks — tasks completed per week. */
  taskWeekly: { key: string; label: string; count: number }[];
  /** Current score distribution of the user's ideas (stored finalScore). */
  scoreBuckets: { bucket: string; count: number }[];
}

export async function buildTrends(userId: string, tzOverride?: string): Promise<TrendsResult> {
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const tz = tzOverride ?? settings?.timezone ?? "Asia/Tehran";
  const now = new Date();
  const todayKey = dayStringInTz(now, tz);

  // ── 14-day focus window ──
  const dayKeys: string[] = [];
  for (let i = 13; i >= 0; i--) dayKeys.push(addDays(todayKey, -i));
  const windowStart = startOfDayInTz(tz, dayKeys[0]);

  const [entries, completedTasks] = await Promise.all([
    db.timeEntry.findMany({
      where: { userId, startedAt: { gte: windowStart } },
      select: { minutes: true, startedAt: true },
      orderBy: { startedAt: "asc" },
      take: 2000,
    }),
    db.task.findMany({
      where: { userId, status: "DONE", completedAt: { gte: windowStart } },
      select: { completedAt: true },
      orderBy: { completedAt: "asc" },
      take: 2000,
    }),
  ]);

  const focusByDay = new Map<string, number>(dayKeys.map((k) => [k, 0]));
  const doneByDay = new Map<string, number>(dayKeys.map((k) => [k, 0]));
  for (const e of entries) {
    const key = dayStringInTz(e.startedAt, tz);
    if (focusByDay.has(key)) focusByDay.set(key, (focusByDay.get(key) ?? 0) + e.minutes);
  }
  for (const t of completedTasks) {
    if (!t.completedAt) continue;
    const key = dayStringInTz(t.completedAt, tz);
    if (doneByDay.has(key)) doneByDay.set(key, (doneByDay.get(key) ?? 0) + 1);
  }

  const focusDaily = dayKeys.map((k) => ({
    key: k,
    label: weekdayLabelFa(k),
    minutes: focusByDay.get(k) ?? 0,
  }));

  // ── 8-week finance window (Saturday-start weeks, same as reports) ──
  const thisWeekKey = weekStartString(todayKey);
  const weekKeys: string[] = [];
  for (let i = 7; i >= 0; i--) weekKeys.push(addDays(thisWeekKey, -7 * i));
  // Build actual Date windows: a week key's Date boundary.
  const weekWindows = weekKeys.map((k, idx) => ({
    key: k,
    from: startOfDayInTz(tz, k),
    to: idx < weekKeys.length - 1 ? startOfDayInTz(tz, weekKeys[idx + 1]) : now,
  }));

  const txs = await db.financialTransaction.findMany({
    where: {
      userId,
      occurredAt: { gte: weekWindows[0].from },
    },
    select: { type: true, status: true, amount: true, occurredAt: true },
    orderBy: { occurredAt: "asc" },
    take: 2000,
  });

  const financeWeekly = weekWindows.map((w) => {
    let income = 0;
    let expense = 0;
    for (const t of txs) {
      if (t.occurredAt < w.from || t.occurredAt >= w.to) continue;
      // Only COMPLETED transactions are real money — pending is never income.
      if (t.status !== "COMPLETED") continue;
      if (t.type === "INCOME") income += t.amount;
      else expense += t.amount;
    }
    return { key: w.key, label: weekLabelFa(w.key), income, expense };
  });

  // Task completion is charted over the LAST 6 weeks (the finance window is 8).
  const taskWindows = weekWindows.slice(-6);
  const taskWeekly = taskWindows.map((w) => {
    let count = 0;
    for (const t of completedTasks) {
      if (!t.completedAt) continue;
      if (t.completedAt >= w.from && t.completedAt < w.to) count++;
    }
    return { key: w.key, label: weekLabelFa(w.key), count };
  });

  // ── Idea score distribution (stored finalScore — no recomputation) ──
  const scores = await db.ideaScore.findMany({
    where: { userId },
    select: { finalScore: true },
  });
  const scoreBuckets = [
    { bucket: "۰–۲۵", count: scores.filter((s) => s.finalScore < 25).length },
    { bucket: "۲۵–۵۰", count: scores.filter((s) => s.finalScore >= 25 && s.finalScore < 50).length },
    { bucket: "۵۰–۷۰", count: scores.filter((s) => s.finalScore >= 50 && s.finalScore < 70).length },
    { bucket: "۷۰–۸۵", count: scores.filter((s) => s.finalScore >= 70 && s.finalScore < 85).length },
    { bucket: "۸۵–۱۰۰", count: scores.filter((s) => s.finalScore >= 85).length },
  ];

  return {
    generatedAt: now.toISOString(),
    timezone: tz,
    focusDaily,
    financeWeekly,
    taskWeekly,
    scoreBuckets,
  };
}

export { DAY_MS };
