/**
 * Unit — sweep rotation (security-audit fix) with injected fakes.
 *
 * The old sweeps took the FIRST maxUsers rows ordered by userId on EVERY run:
 * with more candidates than the batch, the same first users were swept every
 * heartbeat and everyone else was starved forever — while `truncated: true`
 * honestly reported the truncation, the claimed "next heartbeat picks them
 * up" was false (the query never changed).
 *
 * The rotation contract pinned here:
 *  1. each truncated sweep resumes AFTER the last processed user;
 *  2. the rotation wraps around to the beginning of the order;
 *  3. every candidate is swept within ceil(N / maxUsers) consecutive runs —
 *     no starvation, whoever they are;
 *  4. a full (non-truncated) batch RESETS the rotation — nothing left behind,
 *     nothing to resume;
 *  5. the summary reports cursorFrom / cursorTo / wrapped honestly.
 */
import { describe, expect, it } from "vitest";
import { runAgentSweep } from "@/modules/agent/sweep";
import { runReminderSweep } from "@/modules/notifications/sweep";
import type { AgentSweepCandidate } from "@/modules/agent/sweep";
import type { AgentTickResult } from "@/modules/agent/engine";
import type { ReminderSweepCandidate, ReminderSweepProfile } from "@/modules/notifications/sweep";

function fakeTickResult(): AgentTickResult {
  return {
    mode: "ADVISOR",
    killed: false,
    killReason: "",
    killPreviousMode: "",
    skipped: { quietHours: false, capReached: false, noTasks: false, leaseBusy: false },
    briefing: {
      today: "2026-12-15",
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

/** Shared in-memory rotation harness — mimics the ServerConfig-backed cursor. */
function makeCursorStore() {
  let value: string | null = null;
  return {
    read: async () => value,
    write: async (next: string | null) => {
      value = next;
    },
    get: () => value,
  };
}

describe("agent sweep rotation", () => {
  const users = ["u1", "u2", "u3", "u4", "u5"];

  function candidateList(): Promise<AgentSweepCandidate[]> {
    return Promise.resolve(users.map((u) => ({ userId: u, timezone: "UTC" })));
  }

  it("every candidate is swept within ceil(N/maxUsers) runs — no starvation", async () => {
    const store = makeCursorStore();
    const sweptPerRun: string[][] = [];
    const maxUsers = 2;

    for (let run = 0; run < 5; run++) {
      const swept: string[] = [];
      const summary = await runAgentSweep({
        maxUsers,
        readCursor: store.read,
        writeCursor: store.write,
        listCandidates: async () => {
          // Mirror the production default: resume after the cursor, wrap around.
          const from = await store.read();
          const after = from ? users.filter((u) => u > from) : users;
          const head = after.slice(0, maxUsers);
          const rest = from && head.length < maxUsers ? users.filter((u) => u <= from).slice(0, maxUsers - head.length) : [];
          return [...head, ...rest].map((u) => ({ userId: u, timezone: "UTC" }));
        },
        countCandidates: async () => users.length,
        tick: async (userId) => {
          swept.push(userId);
          return fakeTickResult();
        },
      });
      expect(summary.ticked).toBeLessThanOrEqual(maxUsers);
      sweptPerRun.push(swept);
    }

    const all = sweptPerRun.flat();
    for (const u of users) {
      expect(all).toContain(u); // nobody is skipped by the rotation
    }
    // ceil(5/2) = 3 runs cover everyone; runs 4-5 must exist (rotation continues).
    const coveredWithin = new Set(sweptPerRun.slice(0, 3).flat());
    expect([...coveredWithin].sort()).toEqual([...users].sort());
  });

  it("a truncated sweep reports cursorFrom/cursorTo/wrapped honestly", async () => {
    const store = makeCursorStore();
    // Mirrors the production default listCandidates: resume after the cursor,
    // take maxUsers, wrap around into the remainder of the order.
    const batchedList = async (): Promise<AgentSweepCandidate[]> => {
      const from = await store.read();
      const after = from ? users.filter((u) => u > from) : users;
      const head = after.slice(0, 2);
      const rest = from && head.length < 2 ? users.filter((u) => u <= from).slice(0, 2 - head.length) : [];
      return [...head, ...rest].map((u) => ({ userId: u, timezone: "UTC" }));
    };
    const first = await runAgentSweep({
      maxUsers: 2,
      readCursor: store.read,
      writeCursor: store.write,
      listCandidates: batchedList,
      countCandidates: async () => users.length,
      tick: async () => fakeTickResult(),
    });
    expect(first.truncated).toBe(true);
    expect(first.cursorFrom).toBeNull();
    expect(first.cursorTo).toBe("u2");
    expect(first.wrapped).toBe(false);
    expect(store.get()).toBe("u2");

    const second = await runAgentSweep({
      maxUsers: 2,
      readCursor: store.read,
      writeCursor: store.write,
      listCandidates: batchedList,
      countCandidates: async () => users.length,
      tick: async () => fakeTickResult(),
    });
    expect(second.cursorFrom).toBe("u2");
    expect(second.cursorTo).toBe("u4");
  });

  it("a full batch resets the rotation — nothing left behind, nothing to resume", async () => {
    const store = makeCursorStore();
    const two = ["u1", "u2"];
    const list = (): Promise<AgentSweepCandidate[]> => Promise.resolve(two.map((u) => ({ userId: u, timezone: "UTC" })));
    const first = await runAgentSweep({
      maxUsers: 2,
      readCursor: store.read,
      writeCursor: store.write,
      listCandidates: list,
      countCandidates: async () => two.length,
      tick: async () => fakeTickResult(),
    });
    expect(first.truncated).toBe(false);
    expect(first.cursorTo).toBeNull();
    expect(store.get()).toBeNull(); // cursor cleared — next run starts from the top

    const second = await runAgentSweep({
      maxUsers: 2,
      readCursor: store.read,
      writeCursor: store.write,
      listCandidates: list,
      countCandidates: async () => two.length,
      tick: async () => fakeTickResult(),
    });
    expect(second.cursorFrom).toBeNull();
    expect(second.ticked).toBe(2);
  });
});

describe("reminder sweep rotation", () => {
  const users = ["r1", "r2", "r3", "r4", "r5"];

  it("rotates through all candidates and wraps around (same contract as the agent sweep)", async () => {
    const store = makeCursorStore();
    const maxUsers = 2;
    const allSwept: string[] = [];
    let sawWrap = false;

    for (let run = 0; run < 4; run++) {
      const swept: string[] = [];
      const summary = await runReminderSweep({
        maxUsers,
        now: new Date("2026-12-15T12:00:00.000Z"), // midday — no quiet-hour skips
        readCursor: store.read,
        writeCursor: store.write,
        listCandidates: async () => {
          const from = await store.read();
          const after = from ? users.filter((u) => u > from) : users;
          const head = after.slice(0, maxUsers);
          const rest = from && head.length < maxUsers ? users.filter((u) => u <= from).slice(0, maxUsers - head.length) : [];
          const batch = [...head, ...rest];
          if (from && rest.length > 0) sawWrap = true;
          return batch.map((u) => ({ userId: u }) as ReminderSweepCandidate);
        },
        countCandidates: async () => users.length,
        loadProfiles: async (ids) => new Map(ids.map((id) => [id, { timezone: "UTC", agentPrefs: null } as ReminderSweepProfile])),
        sync: async (userId) => {
          swept.push(userId);
          return { created: 0 };
        },
        pauseSync: async () => ({ created: 0 }),
        escalationSync: async () => ({ created: 0 }),
      });
      expect(summary.synced).toBeLessThanOrEqual(maxUsers);
      allSwept.push(...swept);
    }

    expect(sawWrap).toBe(true); // the rotation wrapped around
    for (const u of users) {
      expect(allSwept).toContain(u); // nobody starved
    }
    const coveredWithin = new Set(allSwept.slice(0, 6));
    expect(coveredWithin.size).toBe(users.length);
  });
});
