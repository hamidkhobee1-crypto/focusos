/**
 * The upgrade-log contract (P2 wave 0.35.0).
 *
 * These tests are the enforcement half of the standing contract between
 * the release process and the in-product upgrade log (راهنما → ارتقا):
 * every shipped wave MUST add its real entry, and the newest entry MUST
 * be the running package.json version. If a wave bumps the version but
 * forgets the log (or vice versa), the suite fails — the released build
 * can never render a log that does not describe it.
 */

import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import {
  CURRENT_APP_VERSION,
  UPGRADE_ENTRIES,
} from "@/modules/changelog/entries";

/** Parse a semver-ish "X.Y.Z" string into comparable numbers. */
function parseVersion(v: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (!m) throw new Error(`not a plain semver: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareDesc(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

describe("upgrade log entries (the standing wave contract)", () => {
  it("is non-empty", () => {
    expect(UPGRADE_ENTRIES.length).toBeGreaterThan(0);
  });

  it("the newest entry equals the running package.json version", () => {
    expect(UPGRADE_ENTRIES[0].version).toBe(pkg.version);
    expect(CURRENT_APP_VERSION).toBe(pkg.version);
  });

  it("lists versions strictly descending and unique", () => {
    for (let i = 1; i < UPGRADE_ENTRIES.length; i++) {
      expect(
        compareDesc(UPGRADE_ENTRIES[i - 1].version, UPGRADE_ENTRIES[i].version),
      ).toBeGreaterThan(0);
    }
    const unique = new Set(UPGRADE_ENTRIES.map((e) => e.version));
    expect(unique.size).toBe(UPGRADE_ENTRIES.length);
  });

  it("every entry carries a real date (ISO YYYY-MM-DD that parses)", () => {
    for (const e of UPGRADE_ENTRIES) {
      expect(e.releasedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const parsed = new Date(`${e.releasedAt}T00:00:00Z`);
      expect(Number.isNaN(parsed.getTime())).toBe(false);
    }
  });

  it("every entry has a title, a phase, and at least one non-empty highlight", () => {
    for (const e of UPGRADE_ENTRIES) {
      expect(e.title.trim().length).toBeGreaterThan(0);
      expect(e.phase.trim().length).toBeGreaterThan(0);
      expect(e.highlights.length).toBeGreaterThan(0);
      for (const h of e.highlights) {
        expect(h.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("contains no placeholder markers anywhere", () => {
    const blob = JSON.stringify(UPGRADE_ENTRIES);
    for (const marker of ["TODO", "XXX", "【", "to be completed"]) {
      expect(blob).not.toContain(marker);
    }
  });

  it("covers the real shipped wave history (hard floor)", () => {
    const versions = new Set(UPGRADE_ENTRIES.map((e) => e.version));
    // Every wave merged before this wave existed must remain in the log.
    for (const v of ["0.28.0", "0.29.0", "0.30.0", "0.31.0", "0.32.0", "0.33.0", "0.34.0"]) {
      expect(versions.has(v)).toBe(true);
    }
  });

  it("dates never go backwards as versions descend", () => {
    for (let i = 1; i < UPGRADE_ENTRIES.length; i++) {
      const prev = new Date(`${UPGRADE_ENTRIES[i - 1].releasedAt}T00:00:00Z`);
      const cur = new Date(`${UPGRADE_ENTRIES[i].releasedAt}T00:00:00Z`);
      expect(prev.getTime()).toBeGreaterThanOrEqual(cur.getTime());
    }
  });
});
