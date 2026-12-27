import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: «قسمت منو ها را با هم
 * ترکیب و ادغام کن خیلی زیاد قسمت شده و زیر مجموعه کاربر را سر در گم می
 * کنند»). These source contracts pin the consolidation so silent drift is
 * impossible (same self-guard pattern as sidebar-neutral.test.ts):
 *
 *  1. The sidebar funnel: exactly 4 groups — خانه → ایده تا اجرا →
 *     درآمد و ریسک → پایش و حساب — holding exactly 12 items (21/6 at wave
 *     #86's start, 11 after the consolidation, 12 since the objectives
 *     surface joined the funnel head in wave 0.27.0-B).
 *  2. No duplicate hrefs; every nav href lands on a REAL rendered surface,
 *     never on a redirect stub.
 *  3. The merged surfaces define their tabs explicitly and import their
 *     sections (each tab keeps its own PageHeader + voice guide + real data).
 *  4. Every pre-consolidation route is an honest redirect stub whose target
 *     tab key EXISTS in the target page's TABS (cross-file consistency — a
 *     renamed tab must break here, not for a user).
 *  5. MergedTabs is a neutral link tablist (decision #61 language: inverted
 *     foreground active pill, aria-selected, never a hue).
 *  6. Mobile bottom-nav stays within the ≤5-slot spec (4 primary + More).
 *  7. First visit opens ALL groups — nothing is hidden by default.
 *  8. The command palette consumes the SAME NAV_GROUPS (single source of
 *     truth survives the redesign).
 *
 * Wave #90 — «ادغام ایده تا اجرا» (owner request: the execution group still
 * showed too many sub-items): /experiments became a tab of /ideas and
 * /focus a tab of /tasks — 13 items → 11.
 */

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel: string) => existsSync(path.join(ROOT, rel));

const NAV = read("src/components/shared/nav-groups.ts");
const SHELL = read("src/components/shared/app-shell.tsx");
const PALETTE = read("src/components/shared/command-palette.tsx");
const TABS_COMPONENT = read("src/components/shared/merged-tabs.tsx");

/** href → relative page file under the dashboard group. */
const pageFile = (href: string) => `src/app/(dashboard)${href}/page.tsx`;

const NAV_HREFS = [...NAV.matchAll(/href: "([^"]+)"/g)]
  .map((m) => m[1])
  .filter((h) => h.startsWith("/"));

const EXPECTED_GROUPS = [
  { key: "home", label: "خانه", items: ["/dashboard", "/agent"] },
  {
    key: "execution",
    label: "ایده تا اجرا",
    // Wave 0.27.0-B — /objectives joins at the head of the funnel: the
    // objective is what the idea-to-execution work is ultimately FOR.
    items: ["/objectives", "/ideas", "/projects", "/tasks", "/adaptive"],
  },
  {
    key: "revenue-risk",
    label: "درآمد و ریسک",
    items: ["/finance", "/risks"],
  },
  {
    key: "review-account",
    label: "پایش و حساب",
    items: ["/reports", "/settings", "/help"],
  },
];

/** Merged surface: page route → its tab keys and section files. */
const MERGED: Record<string, { tabs: string[]; sections: string[] }> = {
  "/ideas": {
    tabs: ["ideas", "scoring", "experiments"],
    sections: ["ideas-section", "scoring-section", "experiments-section"],
  },
  "/tasks": {
    tabs: ["tasks", "plan", "focus"],
    sections: ["tasks-section", "plan-section", "focus-section"],
  },
  "/adaptive": {
    tabs: ["learning", "pauses"],
    sections: ["adaptive-section", "pauses-section"],
  },
  "/finance": {
    // P1-W3 wave 0.32.0 — the customers desk joins the money surface as the
    // third tab (the 0.30.0 CRUD + derived metrics API finally gets its
    // product surface; the structured post-sale feedback loop lives here).
    tabs: ["money", "opportunities", "customers"],
    sections: ["finance-section", "opportunities-section", "customers-section"],
  },
  "/risks": {
    tabs: ["risks", "decisions", "evidence"],
    sections: ["risks-section", "decisions-section", "evidence-section"],
  },
  "/reports": {
    tabs: ["reports", "weekly"],
    sections: ["reports-section", "weekly-section"],
  },
  "/settings": {
    tabs: ["settings", "operational"],
    sections: ["settings-main", "operational-section"],
  },
};

/** Old route → the exact merged URL it must redirect to. */
const REDIRECTS: Record<string, string> = {
  "/scoring": "/ideas?tab=scoring",
  "/experiments": "/ideas?tab=experiments",
  "/planner": "/tasks?tab=plan",
  "/focus": "/tasks?tab=focus",
  "/pauses": "/adaptive?tab=pauses",
  "/opportunities": "/finance?tab=opportunities",
  "/weekly-review": "/reports?tab=weekly",
  "/decisions": "/risks?tab=decisions",
  "/evidence": "/risks?tab=evidence",
  "/profile": "/settings?tab=operational",
};

describe("wave #86 — the consolidated navigation funnel", () => {
  /** hrefs INSIDE the NAV_GROUPS array only (MOBILE_PRIMARY repeats some). */
  const NAV_GROUP_HREFS = (() => {
    const block = NAV.slice(NAV.indexOf("export const NAV_GROUPS"), NAV.indexOf("MOBILE_PRIMARY ="));
    return [...block.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
  })();

  it("the sidebar is exactly 4 groups / 12 items in the funnel order", () => {
    for (const group of EXPECTED_GROUPS) {
      expect(NAV).toContain(`key: "${group.key}"`);
      expect(NAV).toContain(`label: "${group.label}"`);
      for (const href of group.items) {
        expect(NAV).toContain(`href: "${href}"`);
      }
    }
    expect(NAV_GROUP_HREFS.length).toBe(12);
    // No duplicate entry anywhere — duplication was the confusion the owner
    // reported.
    expect(new Set(NAV_GROUP_HREFS).size).toBe(NAV_GROUP_HREFS.length);
  });

  it("every nav href lands on a REAL rendered surface, never a redirect stub", () => {
    for (const href of new Set(NAV_HREFS)) {
      const file = pageFile(href);
      expect(exists(file), `${href} must exist`).toBe(true);
      const src = read(file);
      expect(src, `${href} must not be a redirect stub`).not.toContain("redirect(");
      // A merged wrapper renders MergedTabs (its sections own the headers);
      // a standalone page renders its own PageHeader.
      expect(src, `${href} renders a real surface`).toMatch(/PageHeader|MergedTabs/);
    }
  });

  it("the merged surfaces define their tabs and render their sections", () => {
    for (const [href, spec] of Object.entries(MERGED)) {
      const src = read(pageFile(href));
      expect(src, `${href} uses MergedTabs`).toContain("MergedTabs");
      for (const tab of spec.tabs) {
        expect(src, `${href} declares tab ${tab}`).toContain(`key: "${tab}"`);
      }
      for (const section of spec.sections) {
        const sectionPath = `src/app/(dashboard)${href}/sections/${section}.tsx`;
        expect(exists(sectionPath), `${sectionPath} exists`).toBe(true);
        expect(src, `${href} imports ${section}`).toContain(section);
        // Each section is a real client surface with its own guide.
        const sectionSrc = read(sectionPath);
        expect(sectionSrc).toContain('"use client"');
        expect(sectionSrc, `${section} keeps its voice guide`).toMatch(
          /voiceClip=|VoiceGuide/
        );
        // A moved section keeps its own PageHeader — the tab keeps its title.
        expect(sectionSrc).toContain("PageHeader");
      }
    }
  });

  it("every old route is an honest redirect whose target tab really exists", () => {
    for (const [oldHref, target] of Object.entries(REDIRECTS)) {
      const stub = read(pageFile(oldHref));
      // The stub REALLY calls redirect() on the merged target — either the
      // plain redirect(target) shape (wave #86) or the wave-#90
      // param-forwarding shape (the target appears in a template literal).
      expect(stub, `${oldHref} really redirects`).toContain("redirect(");
      expect(stub, `${oldHref} targets ${target}`).toContain(target);
      // A stub renders nothing else — no fake surface, no PageHeader.
      expect(stub).not.toContain("PageHeader");
      const [base, query] = target.split("?");
      const tab = new URLSearchParams(query).get("tab") ?? "";
      const spec = MERGED[base];
      expect(spec, `${base} is a merged surface`).toBeDefined();
      expect(
        spec.tabs,
        `${oldHref} → tab "${tab}" must exist on ${base}`
      ).toContain(tab);
    }
  });

  it("the wave-#90 redirects forward deep-link params (taskId survives)", () => {
    const focusStub = read(pageFile("/focus"));
    expect(focusStub).toContain("searchParams");
    expect(focusStub).toContain("`/tasks?tab=focus");
    const expStub = read(pageFile("/experiments"));
    expect(expStub).toContain("searchParams");
    expect(expStub).toContain("`/ideas?tab=experiments");
  });

  it("MergedTabs is a neutral link tablist — URL is the state, no hue", () => {
    expect(TABS_COMPONENT).toContain('role="tablist"');
    expect(TABS_COMPONENT).toContain('role="tab"');
    expect(TABS_COMPONENT).toContain("aria-selected");
    expect(TABS_COMPONENT).toContain('aria-current={isActive ? "page" : undefined}');
    // Decision #61 language — inverted neutral active pill, never a color.
    expect(TABS_COMPONENT).toContain('"bg-foreground text-background shadow-sm"');
    // Tabs are real links with the tab key as the query param.
    expect(TABS_COMPONENT).toContain("?tab=");
    for (const hue of ["emerald-", "amber-", "rose-", "violet-", "sky-"]) {
      expect(TABS_COMPONENT, `merged-tabs ${hue}`).not.toContain(hue);
    }
  });

  it("mobile bottom-nav stays in spec: 4 primary slots + More", () => {
    const primary = NAV.match(/MOBILE_PRIMARY = \[([\s\S]*?)\] as const/)?.[1] ?? "";
    const hrefs = [...primary.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBe(4);
    for (const href of hrefs) {
      expect(NAV_HREFS, `mobile ${href} is part of the main nav`).toContain(href);
    }
    expect(SHELL).toContain('aria-label="بقیه بخش‌ها"');
  });

  it("first visit opens ALL groups — nothing hidden by default", () => {
    expect(SHELL).toContain("Object.fromEntries(NAV_GROUPS.map((g) => [g.key, true]))");
    // The auto-expand safety net stays: a deep link into a collapsed group
    // reveals the active page.
    expect(SHELL).toContain("auto-expand");
  });

  it("the command palette still consumes the SAME NAV_GROUPS", () => {
    expect(PALETTE).toContain("NAV_GROUPS");
    expect(PALETTE).toContain("group.label");
    expect(PALETTE).toContain("item.href");
  });

  it("the audit scripts follow the consolidation", () => {
    const audit = read("scripts/responsive-audit.mjs");
    // Every tab variant is overflow-audited — each tab is a real surface.
    for (const [, spec] of Object.entries(MERGED)) {
      for (const tab of spec.tabs.slice(1)) {
        expect(audit).toContain(`tab=${tab}`);
      }
    }
    // The voice audit knows sections are surfaces and stubs render nothing.
    const voice = read("scripts/audit_voice_coverage.py");
    expect(voice).toContain("sections/*.tsx");
    expect(voice).toContain("SECTION-NO-GUIDE");
    expect(voice).toContain("is_redirect_stub");
  });

  it("middleware keeps protecting the old routes (redirects never leak pages)", () => {
    const mw = read("src/middleware.ts");
    for (const oldHref of Object.keys(REDIRECTS)) {
      expect(mw, `middleware protects ${oldHref}`).toContain(`"${oldHref}"`);
    }
  });
});
