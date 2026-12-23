"use client";

import * as React from "react";
import { Plus, Target, Trash2, TrendingUp } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { api } from "@/components/shared/api-client";
import { formatFa } from "@/components/shared/format";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Wave 0.27.0-B — «اهداف و نتایج» (the Objectives & Key Results surface).
 * The measurable bridge between the Personal Operating Profile's aspirations
 * and daily execution: an Objective is what the work is FOR, a Key Result is
 * the REAL number that says whether it moved. Progress is DERIVED from the
 * user's own start/target/current values — it can never be typed in directly,
 * and a not-yet-measurable KR says so honestly (null), never "0%".
 */

interface KeyResultDto {
  id: string;
  objectiveId: string;
  title: string;
  unit: string;
  direction: string;
  startValue: number;
  targetValue: number;
  currentValue: number;
  status: string;
  progressPercent: number | null;
  taskCount: number;
  evidenceCount: number;
}

interface ObjectiveDto {
  id: string;
  title: string;
  description: string;
  horizon: string;
  status: string;
  progressPercent: number | null;
  keyResults: KeyResultDto[];
}

const HORIZON_LABELS: Record<string, string> = {
  QUARTER: "سه‌ماهه",
  YEAR: "سالانه",
  LONG: "بلندمدت",
};
const OBJECTIVE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "فعال",
  ACHIEVED: "محقق‌شده",
  DROPPED: "کنارگذاشته",
};
const KR_STATUS_LABELS: Record<string, string> = {
  OPEN: "باز",
  HIT: "رسیده به هدف",
  MISSED: "از دست رفته",
  DROPPED: "کنارگذاشته",
};

export default function ObjectivesPage() {
  const [objectives, setObjectives] = React.useState<ObjectiveDto[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [krFor, setKrFor] = React.useState<ObjectiveDto | null>(null);
  const [progressFor, setProgressFor] = React.useState<KeyResultDto | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ objectives: ObjectiveDto[] }>("/api/objectives");
      setObjectives(data.objectives);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      setObjectives(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const removeObjective = async (o: ObjectiveDto) => {
    if (!window.confirm(`حذف «${o.title}»؟ نتایج کلیدی آن هم حذف می‌شوند؛ وظیفه‌ها و شواهد فقط از هدف جدا می‌شوند.`)) return;
    try {
      await api(`/api/objectives/${o.id}`, { method: "DELETE" });
      toast.success("هدف حذف شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const removeKr = async (kr: KeyResultDto) => {
    if (!window.confirm(`حذف «${kr.title}»؟`)) return;
    try {
      await api(`/api/key-results/${kr.id}`, { method: "DELETE" });
      toast.success("نتیجهٔ کلیدی حذف شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="اهداف و نتایج"
        description="پل قابل‌اندازه‌گیری بین چشم‌انداز و اجرای روزمره — پیشرفت از اعداد واقعی شما محاسبه می‌شود، نه از احساس."
        voiceClip="objectives"
        actions={
          <Button onClick={() => setCreateOpen(true)} aria-label="هدف جدید">
            <Plus className="size-4" /> هدف جدید
          </Button>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : !objectives || objectives.length === 0 ? (
        <EmptyState
          icon={Target}
          title="هنوز هدفی ثبت نشده"
          hint="اولین هدف سه‌ماهه‌ات را بساز و برای آن نتیجهٔ کلیدی قابل‌اندازه‌گیری تعریف کن."
          action={
            <Button onClick={() => setCreateOpen(true)} variant="outline">
              <Plus className="size-4" /> هدف جدید
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {objectives.map((o) => (
            <Card key={o.id}>
              <CardHeader className="flex-row items-start justify-between space-y-0">
                <div className="space-y-1.5">
                  <CardTitle className="text-base leading-6">{o.title}</CardTitle>
                  {o.description ? (
                    <CardDescription className="line-clamp-2">{o.description}</CardDescription>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Badge variant="outline">{HORIZON_LABELS[o.horizon] ?? o.horizon}</Badge>
                    <Badge variant={o.status === "ACTIVE" ? "secondary" : "outline"}>
                      {OBJECTIVE_STATUS_LABELS[o.status] ?? o.status}
                    </Badge>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setKrFor(o)} aria-label={`نتیجهٔ کلیدی جدید برای ${o.title}`}>
                    <Plus className="size-4" /> نتیجهٔ کلیدی
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => void removeObjective(o)} aria-label={`حذف ${o.title}`}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {o.progressPercent !== null ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">پیشرفت هدف (میانگین نتایج قابل‌اندازه‌گیری)</span>
                      <span className="font-medium" dir="ltr">%{formatFa(o.progressPercent)}</span>
                    </div>
                    <Progress value={o.progressPercent} aria-label={`پیشرفت ${o.title}`} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    هنوز نتیجهٔ کلیدی قابل‌اندازه‌گیری ندارد — پیشرفت این هدف هنوز یک عدد واقعی نیست.
                  </p>
                )}
                {o.keyResults.length === 0 ? (
                  <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                    بدون نتیجهٔ کلیدی، هدف فقط یک آرزوست — یکی اضافه کن.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {o.keyResults.map((kr) => (
                      <li key={kr.id} className="rounded-lg border p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-medium leading-6">{kr.title}</p>
                            <p className="text-xs text-muted-foreground" dir="auto">
                              {formatFa(kr.currentValue)} از {formatFa(kr.targetValue)} {kr.unit}
                              {kr.direction === "DOWN" ? " (کاهش مطلوب)" : ""} · {KR_STATUS_LABELS[kr.status] ?? kr.status}
                              {" · "}
                              {formatFa(kr.taskCount)} وظیفه · {formatFa(kr.evidenceCount)} شواهد
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setProgressFor(kr)}
                              aria-label={`ثبت پیشرفت ${kr.title}`}
                            >
                              <TrendingUp className="size-4" /> ثبت پیشرفت
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => void removeKr(kr)} aria-label={`حذف ${kr.title}`}>
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                        <div className="mt-2">
                          {kr.progressPercent !== null ? (
                            <Progress value={kr.progressPercent} aria-label={`پیشرفت ${kr.title}`} />
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              قابل‌اندازه‌گیری نیست (فاصلهٔ شروع تا هدف صفر است یا نتیجه کنارگذاشته شده).
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CreateObjectiveDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => void load()}
      />
      {krFor ? (
        <CreateKeyResultDialog
          objective={krFor}
          open={krFor !== null}
          onOpenChange={(open) => {
            if (!open) setKrFor(null);
          }}
          onCreated={() => void load()}
        />
      ) : null}
      {progressFor ? (
        <UpdateProgressDialog
          kr={progressFor}
          open={progressFor !== null}
          onOpenChange={(open) => {
            if (!open) setProgressFor(null);
          }}
          onSaved={() => void load()}
        />
      ) : null}
    </div>
  );
}

function CreateObjectiveDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [horizon, setHorizon] = React.useState("QUARTER");
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/objectives", {
        method: "POST",
        body: JSON.stringify({ title, description, horizon }),
      });
      toast.success("هدف ثبت شد");
      setTitle("");
      setDescription("");
      setHorizon("QUARTER");
      onOpenChange(false);
      onCreated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>هدف جدید</DialogTitle>
          <VoiceGuide clip="objectives-form" compact />
          <DialogDescription>هدفی که چند پروژه به آن خدمت می‌کنند — برای مثال «اولین درآمد پایدار».</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="obj-title">عنوان هدف</Label>
            <Input
              id="obj-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: رسیدن به ۵۰ میلیون تومان درآمد ماهانه"
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="obj-desc">توضیح (اختیاری)</Label>
            <Textarea
              id="obj-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={2000}
            />
          </div>
          <div className="space-y-2">
            <Label>افق برنامه‌ریزی</Label>
            <Select value={horizon} onValueChange={setHorizon}>
              <SelectTrigger aria-label="افق برنامه‌ریزی">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="QUARTER">سه‌ماهه</SelectItem>
                <SelectItem value="YEAR">سالانه</SelectItem>
                <SelectItem value="LONG">بلندمدت</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={() => void submit()} disabled={busy || title.trim().length < 2}>
            {busy ? "در حال ثبت…" : "ثبت هدف"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateKeyResultDialog({
  objective,
  open,
  onOpenChange,
  onCreated,
}: {
  objective: ObjectiveDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [unit, setUnit] = React.useState("تومان");
  const [direction, setDirection] = React.useState("UP");
  const [startValue, setStartValue] = React.useState("0");
  const [targetValue, setTargetValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/objectives/${objective.id}/key-results`, {
        method: "POST",
        body: JSON.stringify({
          title,
          unit,
          direction,
          startValue: Number(startValue) || 0,
          targetValue: Number(targetValue) || 0,
        }),
      });
      toast.success("نتیجهٔ کلیدی ثبت شد");
      setTitle("");
      setTargetValue("");
      onOpenChange(false);
      onCreated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>نتیجهٔ کلیدی جدید</DialogTitle>
          <VoiceGuide clip="objectives-form" compact />
          <DialogDescription>عددی واقعی که موفقیت «{objective.title}» را می‌سنجد.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="kr-title">عنوان</Label>
            <Input
              id="kr-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: درآمد خالص ماهانه"
              maxLength={200}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="kr-unit">واحد</Label>
              <Input id="kr-unit" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={40} />
            </div>
            <div className="space-y-2">
              <Label>جهت بهبود</Label>
              <Select value={direction} onValueChange={setDirection}>
                <SelectTrigger aria-label="جهت بهبود">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="UP">افزایش مطلوب</SelectItem>
                  <SelectItem value="DOWN">کاهش مطلوب</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="kr-start">مقدار شروع</Label>
              <Input
                id="kr-start"
                inputMode="decimal"
                dir="ltr"
                value={startValue}
                onChange={(e) => setStartValue(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="kr-target">مقدار هدف</Label>
              <Input
                id="kr-target"
                inputMode="decimal"
                dir="ltr"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={() => void submit()} disabled={busy || title.trim().length < 2 || !targetValue}>
            {busy ? "در حال ثبت…" : "ثبت نتیجه"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UpdateProgressDialog({
  kr,
  open,
  onOpenChange,
  onSaved,
}: {
  kr: KeyResultDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [value, setValue] = React.useState(String(kr.currentValue));
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setValue(String(kr.currentValue));
  }, [kr]);

  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/key-results/${kr.id}`, {
        method: "PATCH",
        body: JSON.stringify({ currentValue: Number(value) || 0 }),
      });
      toast.success("پیشرفت ثبت شد");
      onOpenChange(false);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ثبت پیشرفت واقعی</DialogTitle>
          <VoiceGuide clip="objectives-form" compact />
          <DialogDescription>
            {kr.title} — مقدار فعلی از {formatFa(kr.startValue)} شروع و به {formatFa(kr.targetValue)} {kr.unit} می‌رسد.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="kr-current">مقدار فعلی ({kr.unit})</Label>
          <Input
            id="kr-current"
            inputMode="decimal"
            dir="ltr"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? "در حال ثبت…" : "ثبت"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
