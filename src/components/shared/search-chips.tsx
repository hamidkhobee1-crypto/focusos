"use client";

import { ArrowLeft } from "lucide-react";
import { formatFa } from "@/components/shared/format";

/**
 * Wave #89 — the ONE suggested-filter chip implementation, shared by the
 * ⌘K palette and the dedicated results page. Wave #88 semantics: a plain
 * button (never a cmdk item — it must not join arrow-key navigation), the
 * count is always a REAL returned count, and `active` only ever reflects a
 * view choice over already-authoritative server results.
 *
 * The `navigates` variant is the palette's «در متن» chip: it redirects to
 * the dedicated results page instead of narrowing the view — not a toggle,
 * so no aria-pressed, and an explicit forward arrow (RTL) so the redirect
 * is honest UI.
 */
export function FilterChip({
  label,
  count,
  active,
  onClick,
  navigates = false,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  /** Wave #89 — navigates to /search instead of narrowing the current view. */
  navigates?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...(navigates ? {} : { "aria-pressed": active })}
      className={
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors " +
        (active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground")
      }
    >
      <span className="max-w-40 truncate">{label}</span>
      <span className={active ? "opacity-80" : "opacity-60"}>{formatFa(count)}</span>
      {navigates ? <ArrowLeft className="size-3 shrink-0" aria-hidden="true" /> : null}
    </button>
  );
}
