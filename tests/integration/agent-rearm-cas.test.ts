/**
 * Integration — re-arm compare-and-set (hardening wave 0.27.0). The first
 * cut of rearmAgent was an unconditional last-writer-wins write whose field
 * set overlaps the kill's: a re-arm racing a concurrent kill could erase the
 * fresh fuse. The CAS now makes a stale re-arm lose with an honest 409.
 * Pinned here: the deterministic CAS primitive (stale expectation loses,
 * current expectation wins), the concurrent re-arm/re-arm invariant (never
 * both "first"), the kill/rearm interleaving invariants, and the backward-
 * compatible re-arm of a NOT-killed agent (stale lease cleanup).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { killAgent, rearmAgent, clearAgentFuseCas } from "@/modules/agent/service";
import { ApiError } from "@/lib/api/api-error";

let A: { id: string };
let B: { id: string };
const stamp = Date.now();

async function makeUser(name: string, mode: string) {
  return db.user.create({
    data: {
      email: `rearm-cas-${stamp}-${name}@focusos.local`,
      name: `RearmCAS ${name}`,
      passwordHash: "x",
      settings: { create: { agentMode: mode } },
    },
  });
}

async function stateOf(userId: string) {
  return db.userSettings.findUniqueOrThrow({ where: { userId } });
}

beforeAll(async () => {
  A = await makeUser("A", "OPERATOR");
  B = await makeUser("B", "ADVISOR");
});

describe("re-arm CAS (kill/rearm concurrency contract)", () => {
  it("the CAS primitive wins on the CURRENT state and loses on ANY stale state", async () => {
    await killAgent(A.id, undefined);
    const s = await stateOf(A.id);
    expect(s.agentKilledAt).not.toBeNull();
    expect(s.agentMode).toBe("OFF");
    // Stale killedAt (a fuse from a different instant) must lose.
    expect(await clearAgentFuseCas(A.id, new Date(s.agentKilledAt!.getTime() + 1), "OFF", "COPILOT")).toBe(false);
    // Stale mode must lose.
    expect(await clearAgentFuseCas(A.id, s.agentKilledAt, "OPERATOR", "COPILOT")).toBe(false);
    // The fuse survived BOTH losing writes — the emergency stop is intact.
    const intact = await stateOf(A.id);
    expect(intact.agentKilledAt).not.toBeNull();
    expect(intact.agentMode).toBe("OFF");
    expect(intact.agentKillReason).not.toBe("");
    // The exact current state wins and clears the fuse.
    expect(await clearAgentFuseCas(A.id, s.agentKilledAt, "OFF", "OPERATOR")).toBe(true);
    const cleared = await stateOf(A.id);
    expect(cleared.agentKilledAt).toBeNull();
    expect(cleared.agentMode).toBe("OPERATOR");
  });

  it("two concurrent re-arms never both land as the clearing writer of the same fuse", async () => {
    await killAgent(B.id, "مسابقهٔ بازنشانی");
    const results = await Promise.allSettled([
      rearmAgent(B.id, "OPERATOR"),
      rearmAgent(B.id, "COPILOT"),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    // Whichever re-arm reads the fuse BEFORE the other cleared it must lose
    // with the honest 409 — the fuse can only be cleared by the writer that
    // saw exactly the state it read.
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    if (rejected.length > 0) {
      expect(fulfilled.length).toBe(1);
      const err = rejected[0].reason as ApiError;
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(409);
      expect(err.code).toBe("AGENT_STATE_CONCURRENT");
    }
    // End state is always consistent: fuse cleared exactly once, one mode.
    const s = await stateOf(B.id);
    expect(s.agentKilledAt).toBeNull();
    expect(["OPERATOR", "COPILOT"]).toContain(s.agentMode);
    expect(s.agentKillReason).toBe("");
  });

  it("kill vs re-arm interleaving: the emergency stop is never silently erased", async () => {
    for (let round = 0; round < 5; round++) {
      await db.userSettings.update({
        where: { userId: B.id },
        data: { agentMode: "ADVISOR", agentKilledAt: null, agentKillReason: "", agentPreviousMode: "" },
      });
      const results = await Promise.allSettled([
        killAgent(B.id, `دور ${round}`),
        rearmAgent(B.id, "OPERATOR"),
      ]);
      const killResult = results[0];
      const rearmResult = results[1];
      expect(killResult!.status).toBe("fulfilled"); // the kill is unconditional on purpose
      const s = await stateOf(B.id);
      if (rearmResult!.status === "rejected") {
        // A losing re-arm must never have touched the fuse.
        expect(s.agentKilledAt).not.toBeNull();
      }
      if (s.agentKilledAt === null) {
        // A cleared fuse implies the re-arm won on state it actually read.
        expect(rearmResult!.status).toBe("fulfilled");
        expect(s.agentMode).toBe("OPERATOR");
      }
    }
  });

  it("re-arm of a NOT-killed agent still works (stale lease cleanup, backward compatible)", async () => {
    await db.userSettings.update({
      where: { userId: A.id },
      data: { agentMode: "OFF", agentKilledAt: null, agentTickLeaseAt: new Date() },
    });
    const result = await rearmAgent(A.id, "SUPERVISOR");
    expect(result.mode).toBe("SUPERVISOR");
    const s = await stateOf(A.id);
    expect(s.agentKilledAt).toBeNull();
    expect(s.agentTickLeaseAt).toBeNull();
    expect(s.agentMode).toBe("SUPERVISOR");
  });
});
