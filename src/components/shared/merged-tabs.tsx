import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the sidebar had grown to
 * 21 entries in 6 groups and the sub-items confused the user). Related
 * surfaces now live TOGETHER on one route as tabs instead of scattered menu
 * entries, so the sidebar shrinks to 4 groups / 13 items.
 *
 * MergedTabs is the shared tab bar every merged surface renders above its
 * active section. It is a plain SERVER component: tabs are real links with
 * query params (`/tasks?tab=plan`), so the active tab is the URL itself —
 * deep-linkable, back-button friendly, no client state to drift. The active
 * pill uses the SAME neutral emphasis language as the sidebar (decision #61):
 * inverted foreground tile, never a hue; inactive pills are quiet outlines.
 */
export interface MergedTab {
  /** Query-param value that selects this tab (omitted = default tab). */
  key: string;
  /** Persian label shown in the pill. */
  label: string;
  /** Base path without query (e.g. "/tasks"). */
  href: string;
}

export function MergedTabs({
  tabs,
  active,
  ariaLabel,
}: {
  tabs: readonly MergedTab[];
  active: string;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex animate-fade-up flex-wrap items-center gap-1.5 rounded-xl border border-sidebar-border bg-foreground/[0.03] p-1.5"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? "page" : undefined}
            href={tab.key === tabs[0].key ? tab.href : `${tab.href}?tab=${tab.key}`}
            className={cn(
              "flex h-8 items-center rounded-lg px-3 text-sm font-medium transition-all duration-150 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
              isActive
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
