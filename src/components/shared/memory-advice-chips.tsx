"use client";

/**
 * MemoryAdviceChips — wave #83: the real strategy-memory advisory chips on
 * the daily plan. The block renders ONLY when the task has actual closed
 * ledger rows (an absent memory = the honest «no history yet», never a
 * fabricated suggestion). Advisory by construction: every chip carries the
 * real sample count and the LOW_SAMPLE/SUFFICIENT label, and the block
 * states plainly that no experience is a law — nothing here can block or
 * mutate the plan.
 */

import { AlertTriangle, ThumbsUp } from "lucide-react";
import type { TaskMemoryAdvice } from "@/components/shared/api-types";

export function MemoryAdviceChips({ memory }: { memory?: TaskMemoryAdvice }) {
  if (!memory || (memory.avoid.length === 0 && memory.prefer.length === 0)) return null;

  return (
    <details className="mt-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-1.5">
      <summary className="cursor-pointer select-none text-xs font-medium text-amber-700 dark:text-amber-400">
        حافظهٔ راهبرد ({memory.avoid.length + memory.prefer.length} تجربهٔ واقعی) — مشورتی
      </summary>
      <div className="mt-1.5 space-y-1.5">
        {memory.avoid.map((e) => (
          <div key={e.key} className="flex flex-wrap items-center gap-1.5 text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
            <span className="font-medium">اجتناب:</span>
            <span className="text-muted-foreground">«{e.sampleTitle}»</span>
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">
              {e.failed} شکست واقعی
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              {e.sampleWeight === "SUFFICIENT" ? "نمونهٔ کافی" : "نمونهٔ کم"}
            </span>
          </div>
        ))}
        {memory.prefer.map((e) => (
          <div key={e.key} className="flex flex-wrap items-center gap-1.5 text-xs">
            <ThumbsUp className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
            <span className="font-medium">ترجیح:</span>
            <span className="text-muted-foreground">«{e.sampleTitle}»</span>
            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-600">
              {e.succeeded} موفقیت واقعی
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              {e.sampleWeight === "SUFFICIENT" ? "نمونهٔ کافی" : "نمونهٔ کم"}
            </span>
          </div>
        ))}
        <p className="text-[11px] leading-4 text-muted-foreground">
          حافظه مشورتی است — تعداد نمونه و شرایط را بسنجید؛ هیچ تجربه‌ای قانون قطعی نیست.
        </p>
      </div>
    </details>
  );
}
