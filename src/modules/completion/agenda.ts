/**
 * The weekly defense agenda (P2 wave 0.36.0 — «رجیستر ناتمام‌ها به جلسهٔ
 * دفاع هفتگی می‌رسد»).
 *
 * A pure, bounded VIEW over the real CompletionRegister (wave 0.34.0) —
 * never a second engine, never stored state, never AI. The weekly review
 * is the owner's defense session: this module shapes the register's
 * deterministic item list into a meeting agenda — the three chains in a
 * fixed order, each with its true total and only its top few items, plus
 * the register's own #1 item as the first action of the session.
 *
 * Honesty invariants (pinned by tests/unit/completion-agenda.test.ts):
 *  - input is never mutated; every derived array is fresh;
 *  - deterministic: the same register always produces the same agenda;
 *  - per-chain totals are REAL counts (the top-N bound affects only the
 *    rendered preview, never the numbers);
 *  - an empty register is a real result — a defense session with nothing
 *    open to defend.
 */

import type {
  CompletionItem,
  CompletionRegister,
  GuardianChain,
} from "./guardian";

/** How many items per chain the agenda previews at most. A meeting agenda
 * with a wall of text is not an agenda. Fixed, named, test-pinned. */
export const AGENDA_TOP_PER_CHAIN = 3;

export const AGENDA_CHAIN_LABELS: Record<GuardianChain, string> = {
  MONEY: "پول",
  EXECUTION: "اجرا",
  MARKET: "بازار",
};

/** Fixed chain order — the register's own philosophy: money first, then
 * execution, then market. Never sorted by count (that would flicker). */
export const AGENDA_CHAIN_ORDER: readonly GuardianChain[] = [
  "MONEY",
  "EXECUTION",
  "MARKET",
] as const;

export interface DefenseAgendaChain {
  chain: GuardianChain;
  /** real count of open items in this chain (not the preview bound). */
  total: number;
  /** the chain's first items in the register's own deterministic order. */
  top: CompletionItem[];
}

export interface DefenseAgenda {
  /** real total open items (=== register.counts.total). */
  total: number;
  /** the register's #1 item — highest severity, then oldest, then id. */
  firstAction: CompletionItem | null;
  chains: DefenseAgendaChain[];
  /** passthrough of the register's derivation timestamp (honesty). */
  derivedNow: string;
}

export function buildDefenseAgenda(register: CompletionRegister): DefenseAgenda {
  const byChain = new Map<GuardianChain, CompletionItem[]>();
  for (const chain of AGENDA_CHAIN_ORDER) {
    byChain.set(chain, []);
  }
  // register.items is already deterministically sorted by the guardian
  // (severity → age → id); filtering preserves that order per chain.
  for (const item of register.items) {
    byChain.get(item.chain)?.push(item);
  }

  return {
    total: register.counts.total,
    firstAction: register.items.length > 0 ? register.items[0] : null,
    chains: AGENDA_CHAIN_ORDER.map((chain) => ({
      chain,
      total: byChain.get(chain)?.length ?? 0,
      top: (byChain.get(chain) ?? []).slice(0, AGENDA_TOP_PER_CHAIN),
    })),
    derivedNow: register.now,
  };
}
