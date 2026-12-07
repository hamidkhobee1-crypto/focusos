"use client";

/**
 * AiInsightButton (decision #26) — the Sparkles «دستیار هوشمند» control that
 * exists in EVERY dashboard section. One shared implementation: opens a dialog,
 * POSTs /api/ai/insight for its section and renders the analyst's summary,
 * observations and suggested actions.
 *
 * Voice contract: dynamic feedback rides the runtime announcer (#22) — the
 * ready toast is announced by the toast wrapper and the summary lead-in is
 * spoken through the same single-voice pipeline. Static guides keep using the
 * pre-generated clips; this dialog NEVER plays a guide MP3.
 */

import * as React from "react";
import { ChevronLeft, Loader2, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { voiceAnnouncer } from "@/lib/voice-announce";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/components/shared/api-client";
import { INSIGHT_SECTIONS, type Insight, type InsightSection } from "@/lib/ai/insight";
import { formatFa } from "@/components/shared/format";

interface AiInsightButtonProps {
  section: InsightSection;
  /** Dialog title override; defaults to «دستیار هوشمند — <section>». */
  title?: string;
  className?: string;
}

export function AiInsightButton({ section, title, className }: AiInsightButtonProps) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [insight, setInsight] = React.useState<Insight | null>(null);
  const [source, setSource] = React.useState("");
  const [errorText, setErrorText] = React.useState("");

  const dialogTitle = title ?? `دستیار هوشمند — ${INSIGHT_SECTIONS[section]}`;

  const load = React.useCallback(async () => {
    setLoading(true);
    setErrorText("");
    setInsight(null);
    try {
      const res = await api<{ insight: Insight; source: string; section: string }>(
        "/api/ai/insight",
        { method: "POST", body: JSON.stringify({ section }) }
      );
      setInsight(res.insight);
      setSource(res.source);
      toast.success("تحلیل هوش مصنوعی آماده شد");
      voiceAnnouncer.announce(
        `تحلیل بخش ${INSIGHT_SECTIONS[section]}. ${res.insight.summary.slice(0, 220)}`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید";
      setErrorText(message);
    } finally {
      setLoading(false);
    }
  }, [section]);

  const handleOpen = () => {
    setOpen(true);
    void load();
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={handleOpen}
        className={`h-11 ${className ?? ""}`}
        title="تحلیل هوشمند داده‌های این بخش"
      >
        <Sparkles className="size-4 text-primary" aria-hidden="true" />
        دستیار هوشمند
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              {dialogTitle}
            </DialogTitle>
            <DialogDescription>
              تحلیل بر پایهٔ داده‌های واقعی ثبت‌شدهٔ خودتان انجام می‌شود.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center gap-3 rounded-lg border bg-muted/40 px-4 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              هوش مصنوعی در حال فکر کردن است…
            </div>
          ) : errorText ? (
            <div className="space-y-3">
              <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm leading-6 text-destructive">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {errorText}
              </p>
              <Button variant="outline" onClick={() => void load()} className="h-11 w-full">
                <RefreshCw className="size-4" aria-hidden="true" />
                تلاش دوباره
              </Button>
            </div>
          ) : insight ? (
            <div className="space-y-4">
              <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm leading-7">
                {insight.summary}
              </p>

              <ul className="space-y-2">
                {insight.points.map((point, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm leading-6">
                    <ChevronLeft className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0">{point}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">اقدام‌های پیشنهادی</p>
                <ol className="space-y-2">
                  {insight.actions.map((action, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm leading-6">
                      <Badge variant="secondary" className="mt-0.5 shrink-0">
                        {formatFa(i + 1)}
                      </Badge>
                      <span className="min-w-0">{action}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <p className="text-xs leading-5 text-muted-foreground">
                تحلیل مشورتی است و مدرک بازار یا شواهد اعتبارسنجی محسوب نمی‌شود — منبع پاسخ: مدل
                هوش مصنوعی {source ? `(${source})` : ""}.
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
