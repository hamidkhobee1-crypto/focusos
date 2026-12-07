"use client";

import * as React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError, api } from "@/components/shared/api-client";
import { VoiceGuide } from "@/components/shared/voice-guide";
import type { CompleteTaskResponse, Task } from "@/components/shared/api-types";

interface CompleteTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: Task | null;
  onCompleted: () => void | Promise<void>;
}

/**
 * Completion flow: POST /api/tasks/[id]/complete, with inline recovery for
 * 400 ACCEPTANCE_MISSING (edit criteria then retry) and a clear message for
 * 400 CHECKLIST_INCOMPLETE.
 */
export function CompleteTaskDialog({ open, onOpenChange, task, onCompleted }: CompleteTaskDialogProps) {
  const [evidenceNote, setEvidenceNote] = React.useState("");
  const [evidenceUrl, setEvidenceUrl] = React.useState("");
  const [acceptanceCriteria, setAcceptanceCriteria] = React.useState("");
  const [needsAcceptance, setNeedsAcceptance] = React.useState(false);
  const [checklistWarning, setChecklistWarning] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open && task) {
      setEvidenceNote("");
      setEvidenceUrl("");
      setAcceptanceCriteria(task.acceptanceCriteria ?? "");
      setNeedsAcceptance(!task.acceptanceCriteria);
      setChecklistWarning(null);
    }
  }, [open, task]);

  const complete = async () => {
    if (!task) return;
    setBusy(true);
    setChecklistWarning(null);
    try {
      const res = await api<CompleteTaskResponse>(`/api/tasks/${task.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          evidenceNote: evidenceNote || undefined,
          evidenceUrl: evidenceUrl || undefined,
        }),
      });
      if (res.alreadyDone) {
        toast.info("این وظیفه از قبل انجام شده بود");
      } else {
        toast.success(
          res.evidenceCreated ? "وظیفه انجام شد و شواهد ثبت شد" : "وظیفه انجام شد"
        );
      }
      onOpenChange(false);
      await onCompleted();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "ACCEPTANCE_MISSING") {
        setNeedsAcceptance(true);
        toast.info("اول معیار پذیرش را تکمیل کنید، سپس دوباره تلاش کنید.");
      } else if (error instanceof ApiClientError && error.code === "CHECKLIST_INCOMPLETE") {
        setChecklistWarning(
          error.message || "برخی موارد چک‌لیست این وظیفه هنوز انجام نشده است."
        );
      } else {
        toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      }
    } finally {
      setBusy(false);
    }
  };

  const saveCriteriaAndComplete = async () => {
    if (!task) return;
    if (!acceptanceCriteria.trim()) {
      toast.error("معیار پذیرش نمی‌تواند خالی باشد.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify({ acceptanceCriteria: acceptanceCriteria.trim() }),
      });
      setNeedsAcceptance(false);
      await complete();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setBusy(false);
    }
  };

  if (!task) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            تکمیل وظیفه
            <VoiceGuide clip="tasks-form" compact />
          </DialogTitle>
          <DialogDescription>
            ثبت نتیجه‌ی واقعی وظیفه «{task.title}»؛ در صورت پر بودن فیلدها شواهد به‌صورت خودکار ساخته می‌شود.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {needsAcceptance ? (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                <AlertTriangle className="size-4" aria-hidden="true" />
                معیار پذیرش این وظیفه خالی است
              </p>
              <Label htmlFor="complete-acceptance">معیار پذیرش</Label>
              <Textarea
                id="complete-acceptance"
                value={acceptanceCriteria}
                onChange={(e) => setAcceptanceCriteria(e.target.value)}
                rows={2}
                placeholder="چه شرطی وظیفه را «انجام‌شده» می‌کند؟"
              />
            </div>
          ) : null}

          {checklistWarning ? (
            <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {checklistWarning}
            </p>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="complete-note">یادداشت شواهد (اختیاری)</Label>
            <Textarea
              id="complete-note"
              value={evidenceNote}
              onChange={(e) => setEvidenceNote(e.target.value)}
              rows={2}
              placeholder="چه نتیجه‌ی قابل بررسی به دست آمد؟"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="complete-url">لینک شواهد (اختیاری)</Label>
            <Textarea
              id="complete-url"
              dir="ltr"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              rows={1}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            انصراف
          </Button>
          {needsAcceptance ? (
            <Button onClick={() => void saveCriteriaAndComplete()} disabled={busy} className="h-11">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ذخیره معیار و تکمیل
            </Button>
          ) : (
            <Button onClick={() => void complete()} disabled={busy} className="h-11">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              تکمیل وظیفه
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
