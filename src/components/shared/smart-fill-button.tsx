"use client";

/**
 * SmartFillButton (decision #40) — the shared «دریافت هوشمند» control that
 * lives INSIDE creation forms: وظیفهٔ جدید، ریسک جدید، مدرک جدید، تصمیم جدید،
 * تعریف آزمایش، استراتژی خروج، بازنگری هفتگی و ثبت فرصت جدید (wave 67).
 *
 * One POST /api/ai/form-suggest call resolves REAL context server-side
 * (selected project + its idea + week's numbers) and returns an editable
 * draft; `onApply` hands the fields to the owning form. Nothing is saved
 * automatically — the user reviews and submits themselves.
 */

import * as React from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { api } from "@/components/shared/api-client";

type FormKind =
  | "task"
  | "risk"
  | "evidence"
  | "decision"
  | "experiment"
  | "exit-strategy"
  | "weekly-review"
  | "opportunity"
  // Wave 72 — «این دکمه در تمام بخش‌ها باید باشد»: the seven remaining
  // creation surfaces carry the same control.
  | "goal"
  | "milestone"
  | "deliverable"
  | "phase"
  | "pause-reason"
  | "complete-reason"
  | "finance-note"
  // Wave 78 — «در بخش تمرکز کلید هوشمند پر کردن هم داشته باشد»: the focus
  // session's end-form (result + notes) joins the family.
  | "focus-session"
  // Wave 84 — «دکمه دریافت هوشمند را در تمام قسمت ها باید اعمال کنید»: the
  // create-project dialog («پروژه جدید») joins the family.
  | "project";

interface SmartFillButtonProps {
  kind: FormKind;
  projectId?: string;
  /** Wave #84 — the REAL selected idea for the create-project draft. */
  ideaId?: string;
  /** Current form text passed as a hint (e.g. the title already typed). */
  formHint?: string;
  onApply: (fields: Record<string, unknown>) => void;
  label?: string;
  className?: string;
}

export function SmartFillButton({
  kind,
  projectId,
  ideaId,
  formHint,
  onApply,
  label = "دریافت هوشمند",
  className,
}: SmartFillButtonProps) {
  const [busy, setBusy] = React.useState(false);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api<{
        fields: Record<string, unknown>;
        source: string;
        contextUsed: { project: string | null; idea: string | null };
      }>("/api/ai/form-suggest", {
        method: "POST",
        body: JSON.stringify({
          kind,
          projectId,
          ideaId,
          formHint: formHint || undefined,
        }),
      });
      onApply(res.fields);
      const ctx = res.contextUsed?.project ? ` بر پایهٔ پروژهٔ «${res.contextUsed.project}»` : "";
      toast.success(`پیشنهاد هوشمند اعمال شد${ctx} — همه‌ی فیلدها قابل ویرایش‌اند.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => void run()}
      disabled={busy}
      className={`h-11 ${className ?? ""}`}
      title="پیشنهاد هوشمند فیلدها بر پایهٔ داده‌های واقعی — قابل ویرایش"
    >
      {busy ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <Sparkles className="size-4 text-primary" aria-hidden="true" />
      )}
      {busy ? "در حال فکر کردن…" : label}
    </Button>
  );
}
