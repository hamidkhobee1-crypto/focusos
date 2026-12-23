/**
 * Integration — sweep cursor compare-and-set (hardening wave 0.27.0). Both
 * scheduled heartbeats advance a rotation cursor in ServerConfig; the first
 * cut upserted unconditionally so a slower concurrent sweep could drag the
 * rotation BACKWARD. The CAS write now only lands when the stored cursor is
 * STILL what this sweep read. Pinned: the CAS primitive (create/update/
 * clear/lost-race) for BOTH sweeps against the real ServerConfig table, and
 * one full production sweep whose cursor advance goes through the real CAS
 * path (no injected writers).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  AGENT_SWEEP_CURSOR_KEY,
  readAgentSweepCursor,
  writeAgentSweepCursorCas,
  runAgentSweep,
} from "@/modules/agent/sweep";
import {
  REMINDER_SWEEP_CURSOR_KEY,
  writeReminderSweepCursorCas,
} from "@/modules/notifications/sweep";
import type { AgentTickResult } from "@/modules/agent/engine";

function fakeTickResult(): AgentTickResult {
  return {
    mode: "ADVISOR",
    killed: false,
    killReason: "",
    killPreviousMode: "",
    skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
    briefing: {
      today: "2026-12-23",
      capacityMinutes: 180,
      plannedMinutes: 0,
      planItems: 0,
      planDone: 0,
      openTasks: 0,
      overdueTasks: 0,
      focusMinutesToday: 0,
      activeMainProjects: 0,
      restDay: false,
      nextDue: null,
    },
    recommendations: [],
    autoActions: [],
    actionsUsedToday: 0,
    actionsCapToday: 6,
    prefs: { maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 },
  };
}

const stamp = Date.now();
const createdUserIds: string[] = [];

beforeAll(async () => {
  await db.serverConfig.deleteMany({ where: { key: { in: [AGENT_SWEEP_CURSOR_KEY, REMINDER_SWEEP_CURSOR_KEY] } } });
});

afterAll(async () => {
  await db.serverConfig.deleteMany({ where: { key: { in: [AGENT_SWEEP_CURSOR_KEY, REMINDER_SWEEP_CURSOR_KEY] } } });
});

describe("agent sweep cursor CAS", () => {
  it("create from absent, advance on match, refuse on stale, clear on match", async () => {
    // Absent row + expected=null → create wins.
    expect(await writeAgentSweepCursorCas(`u1-${stamp}`, null)).toBe(true);
    expect(await readAgentSweepCursor()).toBe(`u1-${stamp}`);
    // Expected matches the stored value → advance wins.
    expect(await writeAgentSweepCursorCas(`u2-${stamp}`, `u1-${stamp}`)).toBe(true);
    expect(await readAgentSweepCursor()).toBe(`u2-${stamp}`);
    // Stale expectation (a concurrent sweep already moved it) → lose, no write.
    expect(await writeAgentSweepCursorCas(`u3-${stamp}`, `u1-${stamp}`)).toBe(false);
    expect(await readAgentSweepCursor()).toBe(`u2-${stamp}`);
    // Clear only lands on the exact current value.
    expect(await writeAgentSweepCursorCas(null, `u1-${stamp}`)).toBe(false);
    expect(await writeAgentSweepCursorCas(null, `u2-${stamp}`)).toBe(true);
    expect(await readAgentSweepCursor()).toBeNull();
    // Clearing an already-absent cursor is an honest no-op success.
    expect(await writeAgentSweepCursorCas(null, null)).toBe(true);
  });

  it("the production sweep advances the cursor through the REAL CAS path", async () => {
    // Two real agent users, batch size 1 → the first run truncates and the
    // cursor lands via the CAS (expected=null → create branch).
    for (const name of ["CAS1", "CAS2"]) {
      const u = await db.user.create({
        data: {
          email: `sweep-cas-${stamp}-${name}@focusos.local`,
          name: `SweepCAS ${name}`,
          passwordHash: "x",
          settings: { create: { agentMode: "ADVISOR" } },
        },
      });
      createdUserIds.push(u.id);
    }
    const summary = await runAgentSweep({
      maxUsers: 1,
      tick: async () => fakeTickResult(),
    });
    expect(summary.truncated).toBe(true);
    expect(summary.cursorTo).not.toBeNull();
    expect(await readAgentSweepCursor()).toBe(summary.cursorTo);
    // A full-batch run resets the rotation (CAS clear branch).
    const full = await runAgentSweep({
      maxUsers: 2,
      tick: async () => fakeTickResult(),
    });
    expect(full.truncated).toBe(false);
    expect(full.cursorTo).toBeNull();
    expect(await readAgentSweepCursor()).toBeNull();
  });
});

describe("reminder sweep cursor CAS", () => {
  it("same four CAS outcomes on its own ServerConfig key", async () => {
    expect(await writeReminderSweepCursorCas(`r1-${stamp}`, null)).toBe(true);
    expect(await writeReminderSweepCursorCas(`r2-${stamp}`, `r1-${stamp}`)).toBe(true);
    expect(await writeReminderSweepCursorCas(`r3-${stamp}`, `r1-${stamp}`)).toBe(false);
    const row = await db.serverConfig.findUniqueOrThrow({ where: { key: REMINDER_SWEEP_CURSOR_KEY } });
    expect(row.value).toBe(`r2-${stamp}`);
    expect(await writeReminderSweepCursorCas(null, `r2-${stamp}`)).toBe(true);
    expect(await db.serverConfig.findUnique({ where: { key: REMINDER_SWEEP_CURSOR_KEY } })).toBeNull();
  });
});
