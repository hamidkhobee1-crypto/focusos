/**
 * Unit — Failure Intelligence dashboard pin (source-pin style, like the
 * metric-definition/nav guards). The audit finding this pins shut: the
 * failure card USED to render only on a successful fetch and sat at 84%
 * page depth — a user could never see it and nothing in the tree complained.
 * From this wave on, the dashboard MUST render the card in ALL three states
 * (loading skeleton / error retry / ready), fetch the real endpoint, and
 * expose the retry path — removing any of these fails this test.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("the failure card can never silently vanish again", () => {
  const dashboard = read("src/app/(dashboard)/dashboard/page.tsx");
  const card = read("src/components/shared/failure-intelligence-card.tsx");

  it("the dashboard imports and renders the FailureIntelligenceCard", () => {
    expect(dashboard).toContain("FailureIntelligenceCard");
    expect(dashboard).toContain("<FailureIntelligenceCard");
  });

  it("the card sits next to the plan, NOT at the page tail", () => {
    const fiIndex = dashboard.indexOf("FailureIntelligenceCard data={failureIntel}");
    const focusIndex = dashboard.indexOf("{/* Focus time */}");
    // Wave 0.42.0 — the old tail anchor ({/* Next action suggestion */}) was
    // folded into the hero's primary CTA; the grid's LAST card («خلاصه مالی»)
    // is the honest tail now. The INTENT is unchanged: the mirror must stay
    // high on the page, far from the tail.
    const tailIndex = dashboard.indexOf("خلاصه مالی");
    expect(fiIndex).toBeGreaterThan(-1);
    // The card must render BEFORE the focus-time card and far from the tail.
    expect(fiIndex).toBeLessThan(focusIndex);
    expect(tailIndex - fiIndex).toBeGreaterThan(200);
  });

  it("the dashboard fetches the real endpoint and exposes the retry path", () => {
    expect(dashboard).toContain('"/api/insights/failures"');
    expect(dashboard).toContain("loadFailureIntel");
    expect(dashboard).toContain('state={failureIntelState}');
    expect(dashboard).toContain("onRetry={loadFailureIntel}");
  });

  it("the card renders ALL THREE states — silent-null-on-error is forbidden", () => {
    expect(card).toContain('state === "loading"');
    expect(card).toContain('state === "error"');
    expect(card).toContain("تلاش دوباره");
    // The error state must render a REAL card shell with the honest message.
    expect(card).toContain("گزارش هوش شکست اکنون در دسترس نیست");
  });

  it("the ready card still carries the metric definition + data source inline", () => {
    expect(card).toContain("نرخ عدم انجام = آیتم‌های انجام‌نشدهٔ روزهای گذشته");
    expect(card).toContain("منبع داده");
  });
});
