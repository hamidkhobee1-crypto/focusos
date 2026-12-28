/**
 * The weekly defense agenda's honesty contract (P2 wave 0.36.0).
 *
 * The agenda is a pure VIEW over the real completion register. These tests
 * pin the invariants that make it trustworthy in a defense session:
 * determinism, purity, real (unbounded) counts, the bounded preview, and
 * the empty-register truth.
 */

import { describe, expect, it } from "vitest";
import {
  AGENDA_CHAIN_ORDER,
  AGENDA_TOP_PER_CHAIN,
  buildDefenseAgenda,
} from "@/modules/completion/agenda";
import {
  buildCompletionRegister,
  type CompletionItem,
  type CompletionRegister,
  type CompletionRegisterInput,
  type GuardianChain,
} from "@/modules/completion/guardian";

const NOW = "2026-12-28T00:00:00.000Z";

function baseInput(): CompletionRegisterInput {
  return {
    now: NOW,
    receivables: [
      {
        id: "r1",
        kind: "INVOICED",
        status: "PENDING",
        amount: 2_000_000,
        currency: "IRT",
        occurredAt: "2026-12-01T00:00:00.000Z",
        customerName: "شرکت الف",
      },
      {
        id: "r2",
        kind: "ACTUAL",
        status: "PENDING",
        amount: 500_000,
        currency: "IRT",
        occurredAt: "2026-12-05T00:00:00.000Z",
        description: "پرداخت بی‌نام",
      },
    ],
    tasks: [
      { id: "t1", title: "وظیفهٔ عقب‌افتاده", dueDate: "2026-12-20T00:00:00.000Z" },
    ],
    customers: [
      {
        id: "c1",
        displayName: "سرنخ خواب‌گرفته",
        status: "LEAD",
        createdAt: "2026-12-01T00:00:00.000Z",
        receivedCount: 0,
      },
    ],
  };
}

function deepCopy(register: CompletionRegister): CompletionRegister {
  return JSON.parse(JSON.stringify(register)) as CompletionRegister;
}

describe("buildDefenseAgenda (the weekly defense session's view)", () => {
  const register = buildCompletionRegister(baseInput());

  it("produces the three chains in the fixed order (money, execution, market)", () => {
    const agenda = buildDefenseAgenda(register);
    expect(agenda.chains.map((c) => c.chain)).toEqual([...AGENDA_CHAIN_ORDER]);
    expect(AGENDA_CHAIN_ORDER).toEqual(["MONEY", "EXECUTION", "MARKET"]);
  });

  it("per-chain totals are REAL counts, independent of the preview bound", () => {
    const agenda = buildDefenseAgenda(register);
    const money = agenda.chains.find((c) => c.chain === "MONEY");
    const market = agenda.chains.find((c) => c.chain === "MARKET");
    expect(money?.total).toBe(2); // two stale receivables
    expect(market?.total).toBe(1); // one cold lead
    expect(money?.top.length).toBeLessThanOrEqual(AGENDA_TOP_PER_CHAIN);
    expect(agenda.total).toBe(register.counts.total);
    expect(agenda.chains.reduce((s, c) => s + c.total, 0)).toBe(agenda.total);
  });

  it("firstAction is the register's own #1 item (highest severity, then oldest)", () => {
    const agenda = buildDefenseAgenda(register);
    expect(agenda.firstAction).not.toBeNull();
    expect(agenda.firstAction?.id).toBe(register.items[0].id);
    // The receivables are HIGH severity; the task and lead are MEDIUM/LOW.
    expect(agenda.firstAction?.kind).toBe("RECEIVABLE_STALE");
  });

  it("keeps the register's deterministic order inside each chain", () => {
    const agenda = buildDefenseAgenda(register);
    const money = agenda.chains.find((c) => c.chain === "MONEY")!;
    const expectedIds = register.items
      .filter((i: CompletionItem) => i.chain === "MONEY")
      .map((i) => i.id)
      .slice(0, AGENDA_TOP_PER_CHAIN);
    expect(money.top.map((i) => i.id)).toEqual(expectedIds);
  });

  it("is pure — the input register is never mutated", () => {
    const before = deepCopy(register);
    buildDefenseAgenda(register);
    expect(register).toEqual(before);
  });

  it("is deterministic — same register, same agenda", () => {
    expect(buildDefenseAgenda(register)).toEqual(buildDefenseAgenda(register));
  });

  it("an empty register is a real, honest agenda (nothing open to defend)", () => {
    const empty: CompletionRegister = buildCompletionRegister({ now: NOW });
    const agenda = buildDefenseAgenda(empty);
    expect(agenda.total).toBe(0);
    expect(agenda.firstAction).toBeNull();
    expect(agenda.chains.every((c) => c.total === 0 && c.top.length === 0)).toBe(true);
    expect(agenda.derivedNow).toBe(empty.now);
  });

  it("the preview bound never hides the count: 5 one-chain items → total 5, top 3", () => {
    const input = baseInput();
    input.tasks = Array.from({ length: 5 }, (_, i) => ({
      id: `t${i}`,
      title: `وظیفهٔ عقب‌افتادهٔ ${i}`,
      dueDate: "2026-12-19T00:00:00.000Z",
    }));
    const onlyTasks = buildCompletionRegister(input);
    // Drop non-EXECUTION noise from this focused scenario by using only
    // tasks (receivables/customers removed).
    const pureTasksRegister: CompletionRegister = {
      ...onlyTasks,
      items: onlyTasks.items.filter((i) => i.chain === ("EXECUTION" as GuardianChain)),
      counts: {
        ...onlyTasks.counts,
        total: onlyTasks.items.filter((i) => i.chain === ("EXECUTION" as GuardianChain)).length,
      },
    };
    const agenda = buildDefenseAgenda(pureTasksRegister);
    const execution = agenda.chains.find((c) => c.chain === "EXECUTION")!;
    expect(execution.total).toBe(5);
    expect(execution.top.length).toBe(AGENDA_TOP_PER_CHAIN);
    expect(execution.top.length).toBeLessThan(execution.total);
  });
});
