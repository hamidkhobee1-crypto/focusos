/**
 * Unit — assistant widget: the project-chip slice is disclosed, never silent
 * (wave 0.40.0, source-pin style — continuation of the 0.39.0 contract that
 * pinned the failure card).
 *
 * The audit finding: the assistant fetched /api/projects, sliced the list to
 * 4 chips AT FETCH TIME and rendered them with no disclosure — a user with
 * more than 4 projects never knew the other shortcuts existed. The
 * completion-register card discloses its slice («و N مورد دیگر …») and the
 * failure card joined that contract in 0.39.0; the assistant widget does too
 * now: the real total count is kept beside the slice, and the disclosure
 * names the real remaining count with a real path to the full list.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("assistant project chips can never be cut silently again", () => {
  const widget = read("src/components/shared/assistant-widget.tsx");

  it("the fetch keeps the REAL total beside the sliced chips", () => {
    expect(widget).toContain("projectTotal");
    expect(widget).toContain("setProjectTotal(all.length)");
    // The slice stays at fetch time (bounded state), but no longer blind.
    expect(widget).toMatch(/all\s*\n\s*\.slice\(0, 4\)/);
  });

  it("the disclosure names the real remaining count — never a guess", () => {
    expect(widget).toContain("formatFa(projectTotal - chips.length)");
    expect(widget).toContain("پروژهٔ دیگر");
  });

  it("the disclosure points at the REAL path to the full list", () => {
    expect(widget).toContain('<Link href="/projects"');
  });

  it("no disclosure when everything is already shown (no empty promises)", () => {
    expect(widget).toContain("projectTotal > chips.length");
  });

  it("the error path resets the count too — a failed fetch never fakes a count", () => {
    expect(widget).toContain("setProjectTotal(0)");
  });

  it("the sibling disclosed slices still stand — the 0.39.0 pin is intact", () => {
    const card = read("src/components/shared/failure-intelligence-card.tsx");
    expect(card).toContain("الگوی دیگر در همین گزارش");
    const register = read("src/components/shared/completion-register-card.tsx");
    expect(register).toContain("مورد دیگر در همین دفتر");
  });
});
