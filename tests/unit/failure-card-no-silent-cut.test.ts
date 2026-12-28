/**
 * Unit — Failure Intelligence card: the silent CUT is pinned shut (wave
 * 0.39.0, source-pin style like the dashboard/nav guards).
 *
 * The audit finding: the ready card rendered patterns.slice(0, 4) with NO
 * disclosure. After §5.4 (wave 0.38.0) the engine carries 15 detectors +
 * HEALTHY and a struggling-but-active account can genuinely co-fire 6–9
 * patterns — the card dropped the rest WITHOUT A WORD. The engine had just
 * stopped rendering "silence instead of health"; the card was still doing
 * "health instead of the whole truth". The sibling completion-register card
 * already disclosed its slice («و N مورد دیگر …») — the honesty mirror must
 * too. Removing the disclosure, the toggle, or the full-array render path
 * fails this test.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("the failure card can never silently cut findings again", () => {
  const card = read("src/components/shared/failure-intelligence-card.tsx");

  it("the OLD silent form is gone — the literal undivulged slice may not return", () => {
    expect(card).not.toContain("{data.patterns.slice(0, 4).map((p) => (");
  });

  it("the card renders from a disclosed visible-set, not an ad-hoc inline slice", () => {
    expect(card).toContain("shownPatterns.map");
    expect(card).toContain("showAllPatterns");
    expect(card).toContain("PATTERN_PREVIEW_COUNT");
  });

  it("the disclosure names the REAL remaining count and offers every finding", () => {
    expect(card).toContain("الگوی دیگر در همین گزارش");
    expect(card).toContain("نمایش همهٔ یافته‌ها");
    expect(card).toContain("formatFa(remainingCount)");
    // The count is the honest delta, not a guess or a constant.
    expect(card).toContain("data.patterns.length - PATTERN_PREVIEW_COUNT");
  });

  it("the toggle is a real, accessible control", () => {
    expect(card).toContain("aria-expanded={showAllPatterns}");
    expect(card).toContain("setShowAllPatterns");
  });

  it("the expanded path renders the FULL pattern array — nothing unreachable", () => {
    expect(card).toContain("? data.patterns");
  });

  it("the engine contract this pins against is real: 15 detectors + HEALTHY", () => {
    const engine = read("src/modules/execution/failure-intelligence.ts");
    for (const id of [
      "MISS_RATE_HIGH",
      "SYSTEM_OVERCOMMIT",
      "CHRONIC_AVOIDED_TASK",
      "BLOCKED_AGING",
      "OVERDUE_BACKLOG",
      "AGENT_REJECTED_STREAK",
      "STALE_PENDING_ACTIONS",
      "REST_AVOIDANCE",
      "TREND_WORSENING",
      "STRATEGY_FAILURE_DOMINANT",
      "INACTIVITY_SILENCE",
      "SILENT_START",
      "EMPTY_LEDGER",
      "TASK_SWITCHING",
      "SCOPE_EXPANSION",
      "HEALTHY",
    ]) {
      expect(engine).toContain(`id: "${id}"`);
    }
  });

  it("the disclosure lives in the READY card only — loading/error shells untouched", () => {
    const loadingIdx = card.indexOf('state === "loading"');
    const errorIdx = card.indexOf('state === "error"');
    const readyIdx = card.indexOf("const shownPatterns");
    expect(loadingIdx).toBeGreaterThan(-1);
    expect(errorIdx).toBeGreaterThan(loadingIdx);
    expect(readyIdx).toBeGreaterThan(errorIdx);
  });
});
