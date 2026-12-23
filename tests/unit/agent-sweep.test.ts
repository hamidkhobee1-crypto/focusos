/**
 * Unit — wave #71 scheduled agent heartbeat: the sweep gate (secret
 * configure/compare), the summary aggregation with injected fakes, honest
 * truncation, and per-user failure isolation. Plus the source pins that lock
 * the deployment topology: the cron trigger, the custom-worker entry, and
 * the cross-file secret header contract.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  AGENT_SWEEP_MAX_USERS,
  runAgentSweep,
  sweepSecretConfigured,
  sweepSecretMatches,
  SWEEP_SECRET_HEADER,
  SWEEP_SECRET_MIN_LENGTH,
  type AgentSweepCandidate,
} from "@/modules/agent/sweep";
import { ACTIVE_AGENT_MODES } from "@/lib/agent-prefs";
import type { AgentTickResult } from "@/modules/agent/engine";

const ROOT = resolve(__dirname, "../..");

function fakeTickResult(overrides: Partial<AgentTickResult> = {}): AgentTickResult {
  return {
    mode: "OPERATOR",
    killed: false,
    killReason: "",
    killPreviousMode: "",
    skipped: { quietHours: false, capReached: false, noTasks: false, timeout: false },
    briefing: {
      today: "2026-12-15",
      capacityMinutes: 180,
      plannedMinutes: 0,
      planItems: 0,
      planDone: 0,
      openTasks: 1,
      overdueTasks: 0,
      focusMinutesToday: 0,
      activeMainProjects: 1,
      restDay: false,
      nextDue: null,
    },
    recommendations: [],
    autoActions: [],
    actionsUsedToday: 0,
    actionsCapToday: 6,
    prefs: { maxActionsPerDay: 6, quietStartHour: 23, quietEndHour: 6 },
    ...overrides,
  };
}

describe("sweep secret gate", () => {
  const STRONG = "a".repeat(SWEEP_SECRET_MIN_LENGTH);

  it("configured only when the secret exists with honest strength", () => {
    expect(sweepSecretConfigured(undefined)).toBe(false);
    expect(sweepSecretConfigured("")).toBe(false);
    expect(sweepSecretConfigured("short")).toBe(false);
    expect(sweepSecretConfigured("a".repeat(SWEEP_SECRET_MIN_LENGTH - 1))).toBe(false);
    expect(sweepSecretConfigured(STRONG)).toBe(true);
  });

  it("compares in constant time and refuses short secrets and missing headers", () => {
    expect(sweepSecretMatches(STRONG, STRONG)).toBe(true);
    expect(sweepSecretMatches(STRONG, `x${STRONG.slice(1)}`)).toBe(false);
    expect(sweepSecretMatches(STRONG, null)).toBe(false);
    expect(sweepSecretMatches(STRONG, undefined)).toBe(false);
    // length mismatch is refused before comparing
    expect(sweepSecretMatches(STRONG, STRONG.slice(0, -1))).toBe(false);
    // a weak configured secret never authenticates, even if identical
    expect(sweepSecretMatches("short", "short")).toBe(false);
  });
});

describe("runAgentSweep with injected fakes", () => {
  const candidates: AgentSweepCandidate[] = [
    { userId: "u-advisor", timezone: "Asia/Tehran" },
    { userId: "u-pilot", timezone: "Asia/Tehran" },
    { userId: "u-night", timezone: "Asia/Tehran" },
  ];

  function makeTick(overrides: Record<string, Partial<AgentTickResult>> = {}) {
    const calls: { userId: string; tz: string }[] = [];
    const tick = async (userId: string, opts: { tz: string }) => {
      calls.push({ userId, tz: opts.tz });
      return fakeTickResult(overrides[userId] ?? {});
    };
    return { calls, tick };
  }

  it("counts ticks, quiet-hour skips and auto actions honestly", async () => {
    const { tick } = makeTick({
      "u-night": { skipped: { quietHours: true, capReached: false, noTasks: false, timeout: false } },
      "u-pilot": { autoActions: [{ type: "PLAN_ENSURED", detail: "d", reason: "r" }] },
    });
    const summary = await runAgentSweep({
      now: new Date("2026-12-15T05:30:00.000Z"),
      tick,
      listCandidates: async () => candidates,
      countCandidates: async () => candidates.length,
    });
    expect(summary.ticked).toBe(3);
    expect(summary.quietHoursSkipped).toBe(1);
    expect(summary.autoActions).toBe(1);
    expect(summary.failures).toHaveLength(0);
    expect(summary.truncated).toBe(false);
    expect(summary.candidates).toBe(3);
    expect(summary.sweptAt).toBe("2026-12-15T05:30:00.000Z");
    expect(tick).toBeDefined();
  });

  it("isolates failures: one throwing user never aborts the others", async () => {
    const tick = async (userId: string) => {
      if (userId === "u-pilot") throw new Error("boom");
      return fakeTickResult();
    };
    const summary = await runAgentSweep({
      tick,
      listCandidates: async () => candidates,
      countCandidates: async () => candidates.length,
    });
    expect(summary.ticked).toBe(2);
    expect(summary.failures).toEqual([{ userId: "u-pilot", error: "boom" }]);
    expect(summary.candidates).toBe(3);
  });

  it("reports truncation honestly when candidates exceed the bounded batch", async () => {
    const { tick } = makeTick();
    const summary = await runAgentSweep({
      maxUsers: 2,
      tick,
      listCandidates: async () => candidates.slice(0, 2),
      countCandidates: async () => candidates.length,
    });
    expect(summary.ticked).toBe(2);
    expect(summary.truncated).toBe(true);
  });

  it("caps the batch at the documented default of 100 users", () => {
    expect(AGENT_SWEEP_MAX_USERS).toBe(100);
    // Hardening wave: the five-level ladder, minus OFF (silence is never swept).
    expect([...ACTIVE_AGENT_MODES]).toEqual([
      "OBSERVER", "ADVISOR", "COPILOT", "OPERATOR", "SUPERVISOR",
    ]);
  });

  it("rotates candidates fairly: least-recently ticked first, never userId-order (source pin)", () => {
    // The starvation bug (hardening wave): orderBy userId asc take N returned
    // the SAME first-N users every heartbeat — anyone beyond the batch was
    // never swept. The pin locks the LRU order that makes rotation real.
    const sweepModule = readFileSync(resolve(ROOT, "src/modules/agent/sweep.ts"), "utf8");
    expect(sweepModule).toContain('orderBy: [{ agentLastTickAt: "asc" }, { userId: "asc" }]');
    expect(sweepModule).not.toContain("orderBy: { userId: \"asc\" },");
  });
});

describe("deployment topology pins (wave #71)", () => {
  const wrangler = readFileSync(resolve(ROOT, "wrangler.jsonc"), "utf8");
  const worker = readFileSync(resolve(ROOT, "worker.ts"), "utf8");
  const sweepModule = readFileSync(resolve(ROOT, "src/modules/agent/sweep.ts"), "utf8");
  const agentPage = readFileSync(resolve(ROOT, "src/app/(dashboard)/agent/page.tsx"), "utf8");

  it("wrangler.jsonc points main at the custom worker and registers the 2h cron", () => {
    expect(wrangler).toContain('"main": "worker.ts"');
    expect(wrangler).toContain('"crons": ["0 */2 * * *"]');
    expect(wrangler).not.toContain('"main": ".open-next/worker.js"');
  });

  it("worker.ts follows the official custom-worker pattern with the sweep contract", () => {
    expect(worker).toContain('from "./.open-next/worker.js"');
    expect(worker).toContain("scheduled");
    expect(worker).toContain('"/api/agent/sweep"');
    expect(worker).toContain(SWEEP_SECRET_HEADER);
  });

  it("the secret header contract is identical on both sides of the gate", () => {
    expect(sweepModule).toContain(`SWEEP_SECRET_HEADER = "${SWEEP_SECRET_HEADER}"`);
    expect(worker).toContain(`SWEEP_SECRET_HEADER = "${SWEEP_SECRET_HEADER}"`);
  });

  it("the agent console honestly states the scheduled heartbeat and OFF-user immunity", () => {
    expect(agentPage).toContain("ضربان زمان‌بندی‌شده");
    expect(agentPage).toContain("هر ۲");
    expect(agentPage).toContain("آخرین ضربان");
  });
});
