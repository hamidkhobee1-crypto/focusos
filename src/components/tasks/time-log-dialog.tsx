"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/components/shared/api-client";
import { formatFa } from "@/components/shared/format";
import { VoiceGuide } from "@/components/shared/voice-guide";
import type { Task } from "@/components/shared/api-types";

interface TimeLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: Task | null;
  onSaved: () => void | Promise<void>;
}

/** Manual time entry mini-dialog (source=MANUAL). */
export function TimeLogDialog({ open, onOpenChange, task, onSaved }: TimeLogDialogProps) {
  const [minutes, setMinutes] = React.useState("25");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setMinutes("25");
      setNote("");
    }
  }, [open]);

  if (!task) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = Number(minutes);
    if (!Number.isFinite(m) || m < 1 || m > 1440) {
      toast.error("دقیقه باید عددی بین ۱ تا ۱۴۴۰ باشد.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/time-entries", {
        method: "POST",
        body: JSON.stringify({ taskId: task.id, minutes: Math.round(m), note }),
      });
      toast.success(`${formatFa(Math.round(m))} دقیقه ثبت شد`);
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            ثبت زمان دستی
            <VoiceGuide clip="tasks-form" compact />
          </DialogTitle>
          <DialogDescription>زمان صرف‌شده روی «{task.title}» را ثبت کنید.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="timelog-minutes">دقیقه (۱ تا ۱۴۴۰)</Label>
            <Input
              id="timelog-minutes"
              type="number"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="timelog-note">یادداشت (اختیاری)</Label>
            <Input
              id="timelog-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              انصراف
            </Button>
            <Button type="submit" disabled={busy} className="h-11">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ثبت زمان
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
