/**
 * Unit — command palette: the «پروژه‌های من» seed list is disclosed, never
 * silent (wave 0.41.0, source-pin style — third member of the disclosed-slice
 * contract after the failure card (0.39.0) and the assistant chips (0.40.0)).
 *
 * The audit finding: the palette fetched the FULL /api/projects list, then
 * rendered only the first 6 under «پروژه‌های من» with no disclosure — a user
 * with more than 6 projects never knew the rest existed in the quick-jump
 * UI. The honest fix keeps the whole list in state, slices only at render,
 * and names the real remaining count with a real jump to /projects.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("the command palette project seed list can never be cut silently again", () => {
  const palette = read("src/components/shared/command-palette.tsx");

  it("the slice happens at RENDER time over the full state — not a blind cap", () => {
    expect(palette).toContain("PROJECT_SEED_COUNT");
    // The old silent form is forbidden in its exact shape.
    expect(palette).not.toContain("projects.slice(0, 6)");
    expect(palette).toContain("projects.slice(0, PROJECT_SEED_COUNT)");
  });

  it("the disclosure names the real remaining count — derived, never faked", () => {
    expect(palette).toContain("formatFa(projects.length - PROJECT_SEED_COUNT)");
    expect(palette).toContain("پروژهٔ دیگر");
  });

  it("the disclosure jumps to the REAL full list", () => {
    expect(palette).toContain('onSelect={() => go("/projects")}');
  });

  it("no disclosure when everything is already shown (no empty promises)", () => {
    expect(palette).toContain("projects.length > PROJECT_SEED_COUNT");
  });

  it("the count lives beside the same state the fetch fills — a failed fetch can never fake one", () => {
    expect(palette).toContain(
      "setProjects(Array.isArray(data?.projects) ? data.projects : [])",
    );
    // No parallel total state that could drift from the rendered list.
    expect(palette).not.toContain("projectTotal");
  });

  it("the sibling disclosed slices still stand — the 0.39.0/0.40.0 pins are intact", () => {
    const widget = read("src/components/shared/assistant-widget.tsx");
    expect(widget).toContain("پروژهٔ دیگر");
    const card = read("src/components/shared/failure-intelligence-card.tsx");
    expect(card).toContain("الگوی دیگر در همین گزارش");
    const register = read("src/components/shared/completion-register-card.tsx");
    expect(register).toContain("مورد دیگر در همین دفتر");
  });
});
