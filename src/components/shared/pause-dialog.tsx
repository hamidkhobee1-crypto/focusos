"use client";

import * as React from "react";
import { Loader2, PauseCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VoiceGuide } from "@/components/shared/voice-guide";
import {
  PAUSE_CATEGORIES,
  PAUSE_CATEGORY_LABELS,
  type PauseCategory,
} from "@/lib/pause-constants";

/**
 * Wave #80 — the ONE structured-pause dialog, shared by both entry paths
 * (task pause on the tasks page, focus abandonment on the focus page).
 * The product review's phase-1 core: «توقف اجباری همراه با دلیل». All three
 * fields are mandatory in the UI too — the backend re-validates (hiding the
 * button is not enforcement, and a pretty form is not trust).
 */
export interface PauseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  onSubmit: (input: { category: PauseCategory; reason: string; nextAction: string }) => void;
}

export function PauseDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  busy,
  onSubmit,
}: PauseDialogProps) {
  const [category, setCategory] = React.useState<PauseCategory>("TECHNICAL");
  const [reason, setReason] = React.useState("");
  const [nextAction, setNextAction] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setCategory("TECHNICAL");
      setReason("");
      setNextAction("");
    }
  }, [open]);

  const valid = reason.trim().length > 0 && nextAction.trim().length > 0;

  const submit = () => {
    if (!valid || busy) return;
    onSubmit({ category, reason: reason.trim(), nextAction: nextAction.trim() });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PauseCircle className="h-5 w-5" aria-hidden />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* The foundational contract «در تمام بخش‌ها بلا استثنا راهنمای صوتی
            باشد» — the pause dialog is a form dialog, so it carries the same
            pause-ledger guide the ledger page uses. */}
        <div className="-mt-1 flex justify-end">
          <VoiceGuide clip="pauses" />
        </div>
        <div className="space-y-4 py-1">
          <div className="space-y-2">
            <Label htmlFor="pause-category">دسته‌بندی توقف</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as PauseCategory)}>
              <SelectTrigger id="pause-category" aria-label="دسته‌بندی توقف">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAUSE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {PAUSE_CATEGORY_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="pause-reason">چرا متوقف می‌شود؟ (اجباری)</Label>
            <Textarea
              id="pause-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="دلیل واقعی توقف را بنویس — همین متن، یادآورِ بازگشت است."
              rows={3}
              maxLength={2000}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pause-next">اقدام بعدی برای ادامه (اجباری)</Label>
            <Textarea
              id="pause-next"
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="برای از سر گرفتن کار، دقیقاً چه باید کرد؟"
              rows={2}
              maxLength={2000}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            انصراف
          </Button>
          <Button onClick={submit} disabled={!valid || busy} aria-disabled={!valid || busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
