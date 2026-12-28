"use client";

/**
 * Weekly defense agenda card — P2 wave 0.36.0: the completion register
 * joins the weekly defense session. A bounded, read-only VIEW over the
 * SAME derived register the dashboard shows (/api/completion/register,
 * the wave-0.34.0 engine — never a second derivation): the three chains
 * in a fixed order with their REAL counts, the top few items of each
 * chain as the session's agenda, and the register's own #1 item as the
 * first action of the session.
 *
 * Same three honest states as the register card (the wave-0.27.1 lesson):
 * loading → skeleton shell; error → honest compact card with retry;
 * ready → the agenda, or the honest empty line when nothing is open.
 */

import * as React from "react";
import Link from "next/link";
import { Gavel, Lightbulb, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { buildDefenseAgenda, AGENDA_CHAIN_LABELS } from "@/modules/completion/agenda";
import type {
  CompletionRegister,
  GuardianSeverity,
} from "@/modules/completion/guardian";
import type { CompletionRegisterState } from "@/components/shared/completion-register-card";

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

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Gavel className="size-4 text-primary" aria-hidden="true" />
          دستور جلسهٔ دفاع — کارهای واقعاً ناتمام
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function AgendaItem({ item }: { item: CompletionRegister["items"][number] }) {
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
      <Button asChild variant="link" className="mt-1 h-auto p-0 text-xs">
        <Link href={item.href}>رفتن به محل حلقه ←</Link>
      </Button>
    </li>
  );
}

export function CompletionDefenseAgendaCard({
  data,
  state,
  onRetry,
}: {
  data: CompletionRegister | null;
  state: CompletionRegisterState;
  onRetry: () => void;
}) {
  if (state === "loading") {
    return (
      <CardShell>
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </CardShell>
    );
  }

  if (state === "error" || data === null) {
    return (
      <CardShell>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            رجیستر ناتمام‌ها در دسترس نشد — هیچ جایگزین فرضی‌ای ساخته نمی‌شود.
          </p>
          <Button variant="outline" onClick={onRetry} className="h-9">
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </Button>
        </div>
      </CardShell>
    );
  }

  const agenda = buildDefenseAgenda(data);

  return (
    <CardShell>
      <div className="space-y-4">
        {agenda.total === 0 ? (
          <p className="text-sm leading-7 text-muted-foreground">
            هیچ حلقهٔ بازی باز نیست — هرچه وجود دارد بسته شده است. جلسهٔ دفاع این
            هفته از ثبت مرور هفته شروع می‌شود، نه از بدهی ناتمام.
          </p>
        ) : (
          <>
            {agenda.firstAction ? (
              <div className="rounded-lg border border-primary/40 bg-primary/5 p-2">
                <p className="px-1 pt-1 text-xs font-medium text-muted-foreground">
                  اولین اقدام جلسه
                </p>
                <AgendaItem item={agenda.firstAction} />
              </div>
            ) : null}
            {agenda.chains
              .filter((c) => c.total > 0)
              .map((c) => (
                <div key={c.chain} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{AGENDA_CHAIN_LABELS[c.chain]}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {c.total} باز
                    </Badge>
                  </div>
                  {c.top.length === 0 ? null : (
                    <ul className="space-y-2">
                      {c.top.map((item) => (
                        <AgendaItem key={item.id} item={item} />
                      ))}
                    </ul>
                  )}
                  {c.total > c.top.length ? (
                    <p className="text-xs text-muted-foreground">
                      {c.total - c.top.length} مورد دیگر در همین زنجیره — فهرست کامل در
                      دفتر ناتمام‌های داشبورد.
                    </p>
                  ) : null}
                </div>
              ))}
          </>
        )}
        <p className="text-xs leading-6 text-muted-foreground">
          مشتقِ لحظه‌ای از ردیف‌های واقعیِ همین لحظه (نه هفتهٔ انتخاب‌شده) با همان
          موتور رجیستر داشبورد — فقط-خواندنی؛ هیچ حلقه‌ای خودکار بسته نمی‌شود.
        </p>
      </div>
    </CardShell>
  );
}
