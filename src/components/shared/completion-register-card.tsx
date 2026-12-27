"use client";

/**
 * Completion Register card — the dashboard's door to the Completion
 * Guardian (P2 wave 0.34.0). Renders the derived register from
 * /api/completion/register: what is genuinely unfinished right now across
 * the three chains — MONEY (open promises past the grace window), EXECUTION
 * (stalled experiments, past-due milestones/tasks, escalations waiting for
 * a human decision), MARKET (cold leads, unpaid active customers, ladders
 * stalled at L1/L2) — each item with its severity, real numbers and ONE
 * concrete completing act. The guardian never acts: every next step is the
 * user's.
 *
 * Same three honest states as the Failure Intelligence card (the wave
 * 0.27.1 lesson, reused verbatim):
 *  - state="loading" → a real skeleton shell at the SAME spot;
 *  - state="error" → an honest compact card with a retry Button;
 *  - state="ready" → the full register, or the honest empty line when
 *    everything that exists is closed. `data === null` in ready renders
 *    nothing (safety only — the dashboard load never leaves it null).
 */

import * as React from "react";
import { Lightbulb, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatFa, currencyLabel } from "@/components/shared/format";
import type {
  CompletionRegister,
  CompletionItem,
  GuardianSeverity,
} from "@/modules/completion/guardian";

const severityClasses: Record<GuardianSeverity, string> = {
  HIGH: "bg-destructive/10 text-destructive border-destructive/30",
  MEDIUM: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
  LOW: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
};

const severityLabels: Record<GuardianSeverity, string> = {
  HIGH: "بحرانی",
  MEDIUM: "متوسط",
  LOW: "کم",
};

export type CompletionRegisterState = "loading" | "error" | "ready";

const DEFINITION_LINE =
  "مشتقِ لحظه‌ای از ردیف‌های واقعیِ خودتان در سه زنجیره: پولِ بی‌پاسخ، اجرای متوقف و بازارِ ساکن — هیچ‌چیز ذخیره یا خودکار بسته نمی‌شود";

function ItemRow({ item }: { item: CompletionItem }) {
  return (
    <li className={cn("rounded-lg border p-3", severityClasses[item.severity])}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold leading-5">{item.title}</span>
        <Badge variant="outline" className="shrink-0 border-current text-[10px]">
          {severityLabels[item.severity]}
        </Badge>
      </div>
      <p className="mt-1 text-xs leading-5 opacity-80">{item.detail}</p>
      <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5">
        <Lightbulb className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{item.nextAction}</span>
      </p>
    </li>
  );
}

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">دفتر ناتمام‌ها</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function CompletionRegisterCard({
  data,
  state,
  onRetry,
}: {
  data: CompletionRegister | null;
  state: CompletionRegisterState;
  onRetry?: () => void;
}) {
  if (state === "loading") {
    return (
      <CardShell>
        <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری دفتر ناتمام‌ها">
          <div className="grid grid-cols-3 gap-2">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
        </div>
      </CardShell>
    );
  }

  if (state === "error") {
    return (
      <CardShell>
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm leading-5">
            دفتر ناتمام‌ها اکنون در دسترس نیست — این بخش با یک خطای گذرا بارگذاری نشد.
          </p>
          <p className="text-xs text-muted-foreground leading-5">{DEFINITION_LINE}.</p>
          {onRetry ? (
            <Button variant="outline" size="sm" className="mt-1" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden />
              تلاش دوباره
            </Button>
          ) : null}
        </div>
      </CardShell>
    );
  }

  if (!data) return null;
  const { counts, items, staleReceivablesMinorByCurrency } = data;
  const currencyEntries = Object.entries(staleReceivablesMinorByCurrency).filter(([, sum]) => sum > 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">دفتر ناتمام‌ها</CardTitle>
        <p className="text-xs text-muted-foreground leading-5">{DEFINITION_LINE}.</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {counts.total === 0 ? (
          <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm leading-6 text-emerald-600 dark:text-emerald-400">
            همهٔ حلقه‌های موجود بسته‌اند — هیچ پولِ بی‌پاسخِ گذشته‌ازمهلت، آزمایشِ خواب‌گرفته،
            سرنخِ بی‌تماس یا تصمیمِ معلق‌ای در دفتر نیست. تازه‌ها را بسازید؛ وقتی باز شدند، همین‌جا برمی‌گردند.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums">{formatFa(counts.bySeverity.HIGH)}</div>
                <div className="text-[11px] text-muted-foreground">بحرانی</div>
              </div>
              <div className="rounded-lg border bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums">{formatFa(counts.bySeverity.MEDIUM)}</div>
                <div className="text-[11px] text-muted-foreground">متوسط</div>
              </div>
              <div className="rounded-lg border bg-muted/40 p-2">
                <div className="text-lg font-bold tabular-nums">{formatFa(counts.bySeverity.LOW)}</div>
                <div className="text-[11px] text-muted-foreground">کم</div>
              </div>
            </div>

            {currencyEntries.length ? (
              <p className="text-xs leading-5 text-muted-foreground">
                پولِ بازِ گذشته‌ازمهلت:{" "}
                {currencyEntries
                  .map(([code, sum]) => `${formatFa(sum)} ${currencyLabel(code)}`)
                  .join(" + ")}
                — فقط ردیف‌های stale همین دفتر؛ جمعِ کل دریافتنی‌ها در صفحهٔ مالی است.
              </p>
            ) : null}

            <ul className="space-y-2" aria-label="اقلام ناتمام">
              {items.slice(0, 4).map((item) => (
                <ItemRow key={item.id} item={item} />
              ))}
            </ul>
            {counts.total > 4 ? (
              <p className="text-xs text-muted-foreground">
                و {formatFa(counts.total - 4)} مورد دیگر در همین دفتر — ردیف‌های بحرانی همیشه بالا هستند.
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
