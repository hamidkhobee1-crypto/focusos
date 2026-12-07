import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Import pin for the announcement layer (decision #22): the toast is the
 * app's action-feedback channel and every message must flow through the
 * wrapper in src/lib/toast.ts so it is spoken as well as shown. A direct
 * `from "sonner"` import outside the allowlist is a silent bypass of the
 * voice contract — forbidden here, exactly like decisions #15/#18 pin the
 * voice-guide contracts.
 *
 * Self-protection guards (the contract must never rot into a tautology):
 *  - the scan must find a real minimum of wrapper imports (a broken glob
 *    must not silently pass)
 *  - every allowlisted file must exist AND still import "sonner" — a stale
 *    allowlist entry (renamed file, refactored renderer) must fail loudly
 *  - every wrapper-importing file must really use the toast API, so the
 *    pin stays meaningful
 */

const SRC_ROOT = join(process.cwd(), "src");
/** The only files allowed to import "sonner" directly. */
const SONNER_ALLOWLIST = [
  "src/lib/toast.ts",
  "src/components/ui/sonner.tsx",
];
/** Below this the scan is considered broken (decision #22 rewired 25 files). */
const MIN_WRAPPER_IMPORTS = 20;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else if (/\.tsx?$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("toast announcement layer import pin (decision #22)", () => {
  const all = walk(SRC_ROOT);
  const rel = (p: string) => p.replace(SRC_ROOT, "src");

  const sonnerImporters = all.filter((f) =>
    readFileSync(f, "utf-8").includes(`from "sonner"`),
  );
  const wrapperImporters = all.filter((f) =>
    readFileSync(f, "utf-8").includes(`from "@/lib/toast"`),
  );

  it("the scan is real — a minimum of app files flow through the wrapper", () => {
    expect(wrapperImporters.length).toBeGreaterThanOrEqual(MIN_WRAPPER_IMPORTS);
  });

  it("sonner is imported ONLY inside the allowlist (no silent bypass)", () => {
    const offenders = sonnerImporters
      .map(rel)
      .filter((f) => !SONNER_ALLOWLIST.includes(f));
    expect(offenders).toEqual([]);
  });

  it("every allowlist entry still exists and still imports sonner", () => {
    for (const allowed of SONNER_ALLOWLIST) {
      const full = join(process.cwd(), allowed);
      expect(statSync(full).isFile(), `${allowed} must exist`).toBe(true);
      expect(
        readFileSync(full, "utf-8").includes(`from "sonner"`),
        `${allowed} is a stale allowlist entry — it no longer imports sonner`,
      ).toBe(true);
    }
  });

  it("the wrapper really speaks: it calls the announcer for toast titles", () => {
    const source = readFileSync(
      join(process.cwd(), "src/lib/toast.ts"),
      "utf-8",
    );
    expect(source).toContain("voiceAnnouncer.announce");
    // all five feedback channels are announced
    for (const channel of ["success", "info", "warning", "error", "message"]) {
      expect(source).toContain(`${channel}(title`);
    }
    // transient channels pass through unannounced — pinned on purpose
    expect(source).toContain("loading(title");
    expect(source).toContain("custom: baseToast.custom");
    expect(source).toContain("promise: baseToast.promise");
    expect(source).toContain("dismiss: baseToast.dismiss");
  });
});
