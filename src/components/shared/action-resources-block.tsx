"use client";

/**
 * ActionResourcesBlock — decision #64: «اقدام امروز» must NOT be a bare
 * checklist. For every action the user gets:
 *   1. «چرا این اقدام؟» — the engine's honest reasons (when present).
 *   2. «چطور انجامش بدهم» — 2-4 concrete method steps.
 *   3. «منابع احتمالی» — real SEARCH links (Google/YouTube/Trends/Scholar/
 *      Wikipedia/Perplexity) built from the action title, honestly labeled
 *      as starting points, never as verified sources.
 * Server fields win; when they are missing (old cached response) the block
 * recomputes locally from the title — the module is pure and AI-free.
 */

import { ExternalLink } from "lucide-react";
import {
  buildActionResources,
  type ActionResource,
  type ActionResources,
} from "@/modules/execution/action-resources";

export interface ActionResourcesBlockProps {
  title: string;
  reasons?: string[];
  approach?: string[];
  resources?: ActionResource[];
  /** Compact variant for dense cards (dashboard top-3). */
  compact?: boolean;
}

export function ActionResourcesBlock({
  title,
  reasons = [],
  approach,
  resources,
  compact = false,
}: ActionResourcesBlockProps) {
  const r: ActionResources =
    approach?.length || resources?.length
      ? { approach: approach ?? [], resources: resources ?? [] }
      : buildActionResources({ title });

  if (r.approach.length === 0 && r.resources.length === 0 && reasons.length === 0) {
    return null;
  }

  return (
    <details className="mt-1.5 rounded-lg border bg-muted/30 px-3 py-1.5">
      <summary className="cursor-pointer select-none text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        راه انجام و منابع احتمالی
      </summary>
      <div className={`mt-2 space-y-2.5 ${compact ? "text-xs" : ""}`}>
        {reasons.length > 0 ? (
          <div>
            <p className="mb-1 text-[11px] font-semibold text-foreground">چرا این اقدام؟</p>
            <ul className="list-disc space-y-0.5 pe-4 text-xs text-muted-foreground">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {r.approach.length > 0 ? (
          <div>
            <p className="mb-1 text-[11px] font-semibold text-foreground">چطور انجامش بدهم</p>
            <ol className="list-decimal space-y-0.5 pe-4 text-xs text-muted-foreground">
              {r.approach.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ) : null}

        {r.resources.length > 0 ? (
          <div>
            <p className="mb-1 text-[11px] font-semibold text-foreground">منابع احتمالی</p>
            <div className="flex flex-wrap gap-1.5">
              {r.resources.map((res) => (
                <a
                  key={`${res.kind}-${res.url}`}
                  href={res.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {res.label}
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                </a>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">
              این پیوندها «جستجو» هستند، نه منبع تأییدشده — نقطهٔ شروعِ راستی‌آزمایی خودت.
            </p>
          </div>
        ) : null}
      </div>
    </details>
  );
}
