"use client";

import * as React from "react";
import Link from "next/link";
import { use } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileStack,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  ScrollText,
  Target,
  Trash2,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { api } from "@/components/shared/api-client";
import { cn } from "@/lib/utils";
import { useSettings } from "@/components/shared/settings-context";
import { ProjectActionButtons } from "@/components/projects/project-actions";
import {
  formatDateFa,
  formatDateTimeFa,
  isoToLocalInput,
  localInputToIso,
  formatFa,
  isPastDate,
} from "@/components/shared/format";
import type {
  Deliverable,
  EvidenceItem,
  ProjectBundle,
} from "@/components/shared/api-types";

const EVIDENCE_TYPES = [
  { value: "LINK", label: "لینک" },
  { value: "NOTE", label: "یادداشت" },
  { value: "REPORT", label: "گزارش" },
  { value: "IMAGE", label: "تصویر" },
  { value: "FILE", label: "فایل" },
  { value: "TEST_RESULT", label: "نتیجه تست" },
  { value: "RECEIPT", label: "رسید" },
] as const;

function evidenceTypeLabel(type: string): string {
  return EVIDENCE_TYPES.find((t) => t.value === type)?.label ?? type;
}

interface MilestoneForm {
  title: string;
  description: string;
  dueDate: string;
}

interface DeliverableForm {
  title: string;
  description: string;
  taskId: string;
}

interface EvidenceForm {
  type: string;
  title: string;
  url: string;
  content: string;
}

export default function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";
  const [bundle, setBundle] = React.useState<ProjectBundle | null>(null);
  const [loading, setLoading] = React.useState(true);

  // Exit strategy form
  const [exitForm, setExitForm] = React.useState({
    continueCondition: "",
    reviseCondition: "",
    stopCondition: "",
    costCap: "",
    targetMetric: "",
    reviewDeadline: "",
  });
  const [exitSaving, setExitSaving] = React.useState(false);

  // Add dialogs
  const [goalTitle, setGoalTitle] = React.useState("");
  const [phaseTitle, setPhaseTitle] = React.useState("");
  const [phaseOrder, setPhaseOrder] = React.useState("1");
  const [milestoneOpen, setMilestoneOpen] = React.useState(false);
  const [milestoneForm, setMilestoneForm] = React.useState<MilestoneForm>({ title: "", description: "", dueDate: "" });
  const [deliverableOpen, setDeliverableOpen] = React.useState(false);
  const [deliverableForm, setDeliverableForm] = React.useState<DeliverableForm>({ title: "", description: "", taskId: "" });
  const [evidenceOpen, setEvidenceOpen] = React.useState(false);
  const [evidenceForm, setEvidenceForm] = React.useState<EvidenceForm>({ type: "LINK", title: "", url: "", content: "" });
  const [busy, setBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<{ kind: "goal" | "milestone" | "phase" | "deliverable" | "evidence"; id: string; title: string } | null>(null);

  const load = React.useCallback(async () => {
    try {
      const data = await api<ProjectBundle>(`/api/projects/${id}`);
      setBundle(data);
      setExitForm({
        continueCondition: data.project.continueCondition ?? "",
        reviseCondition: data.project.reviseCondition ?? "",
        stopCondition: data.project.stopCondition ?? "",
        costCap: data.project.costCap ?? "",
        targetMetric: data.project.targetMetric ?? "",
        reviewDeadline: isoToLocalInput(data.project.reviewDeadline),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const refetch = React.useCallback(() => load(), [load]);

  const childUrl = (kind: string, childId: string) => `/api/projects/${id}/${kind}/${childId}`;

  /* ----------------------------- mutations ----------------------------- */

  const addGoal = async () => {
    if (!goalTitle.trim()) {
      toast.error("عنوان هدف الزامی است.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/projects/${id}/goals`, {
        method: "POST",
        body: JSON.stringify({ title: goalTitle.trim() }),
      });
      setGoalTitle("");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const toggleGoal = async (goalId: string, done: boolean) => {
    try {
      await api(childUrl("goals", goalId), { method: "PATCH", body: JSON.stringify({ done }) });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const addPhase = async () => {
    if (!phaseTitle.trim()) {
      toast.error("عنوان فاز الزامی است.");
      return;
    }
    const order = Number(phaseOrder);
    setBusy(true);
    try {
      await api(`/api/projects/${id}/phases`, {
        method: "POST",
        body: JSON.stringify({ title: phaseTitle.trim(), order: Number.isFinite(order) ? order : 0 }),
      });
      setPhaseTitle("");
      setPhaseOrder(String((Number.isFinite(order) ? order : 0) + 1));
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const completePhase = async (phaseId: string) => {
    try {
      await api(childUrl("phases", phaseId), { method: "PATCH", body: JSON.stringify({ status: "DONE" }) });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneForm.title.trim()) {
      toast.error("عنوان Milestone الزامی است.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: milestoneForm.title.trim(),
        description: milestoneForm.description,
      };
      const due = localInputToIso(milestoneForm.dueDate);
      if (due) payload.dueDate = due;
      await api(`/api/projects/${id}/milestones`, { method: "POST", body: JSON.stringify(payload) });
      setMilestoneOpen(false);
      setMilestoneForm({ title: "", description: "", dueDate: "" });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const completeMilestone = async (milestoneId: string) => {
    try {
      await api(childUrl("milestones", milestoneId), { method: "PATCH", body: JSON.stringify({ status: "DONE" }) });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const addDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverableForm.title.trim()) {
      toast.error("عنوان تحویل‌دادنی الزامی است.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        title: deliverableForm.title.trim(),
        description: deliverableForm.description,
      };
      if (deliverableForm.taskId) payload.taskId = deliverableForm.taskId;
      await api(`/api/projects/${id}/deliverables`, { method: "POST", body: JSON.stringify(payload) });
      setDeliverableOpen(false);
      setDeliverableForm({ title: "", description: "", taskId: "" });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const deliverDeliverable = async (deliverableId: string) => {
    try {
      await api(childUrl("deliverables", deliverableId), {
        method: "PATCH",
        body: JSON.stringify({ status: "DELIVERED" }),
      });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const addEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evidenceForm.title.trim()) {
      toast.error("عنوان شواهد الزامی است.");
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        projectId: id,
        type: evidenceForm.type,
        title: evidenceForm.title.trim(),
        content: evidenceForm.content,
      };
      if (evidenceForm.url.trim()) payload.url = evidenceForm.url.trim();
      await api("/api/evidence", { method: "POST", body: JSON.stringify(payload) });
      setEvidenceOpen(false);
      setEvidenceForm({ type: "LINK", title: "", url: "", content: "" });
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  const saveExitStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    setExitSaving(true);
    try {
      const payload: Record<string, unknown> = {
        continueCondition: exitForm.continueCondition,
        reviseCondition: exitForm.reviseCondition,
        stopCondition: exitForm.stopCondition,
        costCap: exitForm.costCap,
        targetMetric: exitForm.targetMetric,
      };
      const deadline = localInputToIso(exitForm.reviewDeadline);
      payload.reviewDeadline = deadline;
      await api(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
      toast.success("استراتژی خروج ذخیره شد");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setExitSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { kind, id: childId } = deleteTarget;
    const url =
      kind === "evidence" ? `/api/evidence/${childId}` : childUrl(`${kind}s`, childId);
    await api(url, { method: "DELETE" });
    toast.success("حذف شد");
    setDeleteTarget(null);
    await refetch();
  };

  /* ----------------------------- render ----------------------------- */

  if (loading) {
    return (
      <div className="space-y-4">
        <PageHeader title="پروژه" voiceClip="project-detail" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="space-y-4">
        <PageHeader title="پروژه" voiceClip="project-detail" />
        <EmptyState
          title="پروژه پیدا نشد"
          hint="ممکن است حذف شده یا به آن دسترسی نداشته باشید."
          action={
            <Button asChild className="h-11">
              <Link href="/projects">بازگشت به پروژه‌ها</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { project, goals, milestones, phases, deliverables, tasks, evidence } = bundle;
  const openMilestones = milestones.filter((m) => m.status === "OPEN");

  /* Decision #40 — professional flow chart: phases as a connected stepper
     (done → emerald, open/next → primary, pending → muted) + honest progress
     bars for goals/milestones/tasks. Pure CSS, RTL-native. */
  const donePhases = phases.filter((p) => p.status === "DONE").length;
  const nextPhaseIdx = phases.findIndex((p) => p.status !== "DONE");
  const goalsDone = goals.filter((g) => g.done).length;
  const milestonesDone = milestones.filter((m) => m.status === "DONE").length;
  const tasksDone = tasks.filter((t) => t.status === "DONE").length;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const flowRows: Array<{ label: string; done: number; total: number; tone: string }> = [
    { label: "اهداف", done: goalsDone, total: goals.length, tone: "bg-primary" },
    { label: "نقاط عطف", done: milestonesDone, total: milestones.length, tone: "bg-violet-500" },
    { label: "وظایف", done: tasksDone, total: tasks.length, tone: "bg-emerald-500" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{project.title}</h1>
            <StatusBadge status={project.status} />
            <Badge variant={project.role === "MAIN" ? "default" : "secondary"}>
              {project.role === "MAIN" ? "اصلی" : "تحقیقاتی"}
            </Badge>
          </div>
          {project.description ? (
            <p className="max-w-2xl text-sm text-muted-foreground">{project.description}</p>
          ) : null}
          {project.status === "PAUSED" && project.pauseReason ? (
            <p className="text-xs text-muted-foreground">دلیل توقف: {project.pauseReason}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <VoiceGuide clip="project-detail" />
          <Button variant="outline" onClick={() => void refetch()} className="h-11">
            <RefreshCw className="size-4" aria-hidden="true" />
            به‌روزرسانی
          </Button>
          <ProjectActionButtons project={project} onChanged={refetch} compact />
        </div>
      </div>

      {/* Decision #40 — flow chart of phases + honest progress bars */}
      {phases.length > 0 || goals.length > 0 || milestones.length > 0 || tasks.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">فلوچارت پیشرفت پروژه</CardTitle>
            <CardDescription>
              فازها به‌ترتیب اجرا با رنگ وضعیت: سبز = کامل، آبی/اصلی = فاز جاری، خاکستری = در انتظار.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {phases.length > 0 ? (
              <div className="flex flex-wrap items-stretch gap-1.5" role="list" aria-label="فلوچارت فازها">
                {phases.map((p, i) => {
                  const done = p.status === "DONE";
                  const isNext = i === nextPhaseIdx;
                  return (
                    <React.Fragment key={p.id}>
                      <div
                        role="listitem"
                        className={cn(
                          "flex min-w-28 flex-1 flex-col gap-0.5 rounded-lg border p-2.5 text-center transition-colors",
                          done
                            ? "border-emerald-500/40 bg-emerald-500/10"
                            : isNext
                              ? "border-primary/50 bg-primary/10"
                              : "border-border bg-muted/30"
                        )}
                      >
                        <span className="text-[10px] text-muted-foreground">فاز {formatFa(i + 1)}</span>
                        <span className="line-clamp-2 min-h-8 text-xs font-medium">{p.title}</span>
                        <span
                          className={cn(
                            "mx-auto mt-1 size-2 rounded-full",
                            done ? "bg-emerald-500" : isNext ? "bg-primary" : "bg-muted-foreground/40"
                          )}
                          aria-hidden="true"
                        />
                      </div>
                      {i < phases.length - 1 ? (
                        <span
                          className={cn(
                            "mt-5 self-start text-lg leading-none",
                            i < nextPhaseIdx ? "text-emerald-500" : "text-muted-foreground/50"
                          )}
                          aria-hidden="true"
                        >
                          ←
                        </span>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              {flowRows.map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{row.label}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatFa(row.done)}/{formatFa(row.total)} — {formatFa(pct(row.done, row.total))}٪
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", row.tone)}
                      style={{ width: `${pct(row.done, row.total)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            {phases.length > 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {formatFa(donePhases)} فاز از {formatFa(phases.length)} فاز کامل شده است.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Exit strategy */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">استراتژی خروج</CardTitle>
          <CardDescription>شرط ادامه، بازنگری و توقف را از روز اول روشن نگه دارید.</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Decision #40 — «شرط‌ها» smart draft: the assistant drafts the three
              exit conditions + target metric from the project's own real data. */}
          <SmartFillButton
            kind="exit-strategy"
            projectId={id}
            formHint={exitForm.continueCondition}
            onApply={(fields) =>
              setExitForm((p) => ({
                ...p,
                continueCondition:
                  typeof fields.continueCondition === "string" && fields.continueCondition
                    ? fields.continueCondition
                    : p.continueCondition,
                reviseCondition:
                  typeof fields.reviseCondition === "string" && fields.reviseCondition
                    ? fields.reviseCondition
                    : p.reviseCondition,
                stopCondition:
                  typeof fields.stopCondition === "string" && fields.stopCondition
                    ? fields.stopCondition
                    : p.stopCondition,
                targetMetric:
                  typeof fields.targetMetric === "string" && fields.targetMetric
                    ? fields.targetMetric
                    : p.targetMetric,
              }))
            }
          />
          <form onSubmit={saveExitStrategy} className="mt-3 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="exit-continue">شرط ادامه</Label>
              <Textarea
                id="exit-continue"
                value={exitForm.continueCondition}
                onChange={(e) => setExitForm((p) => ({ ...p, continueCondition: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exit-revise">شرط بازنگری</Label>
              <Textarea
                id="exit-revise"
                value={exitForm.reviseCondition}
                onChange={(e) => setExitForm((p) => ({ ...p, reviseCondition: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exit-stop">شرط توقف</Label>
              <Textarea
                id="exit-stop"
                value={exitForm.stopCondition}
                onChange={(e) => setExitForm((p) => ({ ...p, stopCondition: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exit-costcap">سقف هزینه</Label>
              <Input
                id="exit-costcap"
                value={exitForm.costCap}
                onChange={(e) => setExitForm((p) => ({ ...p, costCap: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exit-targetmetric">معیار هدف</Label>
              <Input
                id="exit-targetmetric"
                value={exitForm.targetMetric}
                onChange={(e) => setExitForm((p) => ({ ...p, targetMetric: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exit-reviewdeadline">مهلت بازنگری</Label>
              {/* Decision #64 — the user enters dates in the Jalali calendar. */}
              <JalaliDateInput
                id="exit-reviewdeadline"
                mode="local"
                ariaLabel="مهلت بازنگری"
                value={exitForm.reviewDeadline}
                onChange={(v) => setExitForm((p) => ({ ...p, reviewDeadline: v }))}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={exitSaving} className="h-11">
                {exitSaving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ذخیره استراتژی خروج
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue="goals">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="goals">اهداف ({formatFa(goals.length)})</TabsTrigger>
          <TabsTrigger value="milestones">Milestoneها ({formatFa(milestones.length)})</TabsTrigger>
          <TabsTrigger value="phases">فازها ({formatFa(phases.length)})</TabsTrigger>
          <TabsTrigger value="deliverables">تحویل‌دادنی‌ها ({formatFa(deliverables.length)})</TabsTrigger>
          <TabsTrigger value="tasks">وظایف ({formatFa(tasks.length)})</TabsTrigger>
          <TabsTrigger value="evidence">شواهد ({formatFa(evidence.length)})</TabsTrigger>
        </TabsList>

        {/* Goals */}
        <TabsContent value="goals" className="space-y-3 pt-4">
          <div className="flex flex-wrap gap-2">
            <Input
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="عنوان هدف جدید..."
              aria-label="عنوان هدف"
              className="h-11"
            />
            <Button onClick={() => void addGoal()} disabled={busy} className="h-11 shrink-0">
              <Plus className="size-4" aria-hidden="true" />
              افزودن
            </Button>
          </div>
          {goals.length === 0 ? (
            <EmptyState icon={Target} title="هدفی ثبت نشده" hint="اهداف پروژه را به صورت قابل اندازه‌گیری بنویسید." />
          ) : (
            <ul className="space-y-2">
              {goals.map((goal) => (
                <li key={goal.id}>
                  <Card className="py-0">
                    <CardContent className="flex items-start gap-3 p-4">
                      <Checkbox
                        id={`goal-${goal.id}`}
                        className="mt-1"
                        checked={goal.done}
                        onCheckedChange={(v) => void toggleGoal(goal.id, v === true)}
                        aria-label={`علامت‌گذاری ${goal.title}`}
                      />
                      <div className="min-w-0 flex-1">
                        <label htmlFor={`goal-${goal.id}`} className={`block text-sm font-medium ${goal.done ? "text-muted-foreground line-through" : ""}`}>
                          {goal.title}
                        </label>
                        {goal.targetDate ? (
                          <p className="text-xs text-muted-foreground">هدف تا: {formatDateFa(goal.targetDate, tz)}</p>
                        ) : null}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => setDeleteTarget({ kind: "goal", id: goal.id, title: goal.title })}
                        aria-label={`حذف ${goal.title}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* Milestones */}
        <TabsContent value="milestones" className="space-y-3 pt-4">
          <Button onClick={() => setMilestoneOpen(true)} className="h-11">
            <Plus className="size-4" aria-hidden="true" />
            Milestone جدید
          </Button>
          {milestones.length === 0 ? (
            <EmptyState icon={Flag} title="Milestoneی ثبت نشده" hint="نقاط عطف پروژه را با موعد مشخص تعریف کنید." />
          ) : (
            <ul className="space-y-2">
              {milestones.map((m) => {
                const overdue = m.status === "OPEN" && isPastDate(m.dueDate);
                return (
                  <li key={m.id}>
                    <Card className="py-0">
                      <CardContent className="flex items-start justify-between gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className={`text-sm font-medium ${m.status === "DONE" ? "text-muted-foreground line-through" : ""}`}>
                              {m.title}
                            </h3>
                            {overdue ? <Badge variant="destructive">عقب‌افتاده</Badge> : null}
                          </div>
                          {m.description ? (
                            <p className="text-xs text-muted-foreground">{m.description}</p>
                          ) : null}
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <CalendarClock className="size-3.5" aria-hidden="true" />
                            {m.dueDate ? formatDateFa(m.dueDate, tz) : "بدون موعد"}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {m.status === "OPEN" ? (
                            <Button variant="ghost" size="sm" className="h-8" onClick={() => void completeMilestone(m.id)}>
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                              انجام شد
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            onClick={() => setDeleteTarget({ kind: "milestone", id: m.id, title: m.title })}
                            aria-label={`حذف ${m.title}`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        {/* Phases */}
        <TabsContent value="phases" className="space-y-3 pt-4">
          <div className="flex flex-wrap gap-2">
            <Input
              value={phaseTitle}
              onChange={(e) => setPhaseTitle(e.target.value)}
              placeholder="عنوان فاز جدید..."
              aria-label="عنوان فاز"
              className="h-11 flex-1"
            />
            <Input
              type="number"
              min={0}
              value={phaseOrder}
              onChange={(e) => setPhaseOrder(e.target.value)}
              aria-label="ترتیب فاز"
              className="h-11 w-20"
            />
            <Button onClick={() => void addPhase()} disabled={busy} className="h-11 shrink-0">
              <Plus className="size-4" aria-hidden="true" />
              افزودن
            </Button>
          </div>
          {phases.length === 0 ? (
            <EmptyState icon={ClipboardList} title="فازی ثبت نشده" hint="کار را به فازهای کوچک و مرتب تقسیم کنید." />
          ) : (
            <ul className="space-y-2">
              {[...phases]
                .sort((a, b) => a.order - b.order)
                .map((phase) => (
                  <li key={phase.id}>
                    <Card className="py-0">
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">
                            {formatFa(phase.order)}
                          </span>
                          <span className={`truncate text-sm font-medium ${phase.status === "DONE" ? "text-muted-foreground line-through" : ""}`}>
                            {phase.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {phase.status === "OPEN" ? (
                            <Button variant="ghost" size="sm" className="h-8" onClick={() => void completePhase(phase.id)}>
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                              انجام شد
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            onClick={() => setDeleteTarget({ kind: "phase", id: phase.id, title: phase.title })}
                            aria-label={`حذف ${phase.title}`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                ))}
            </ul>
          )}
        </TabsContent>

        {/* Deliverables */}
        <TabsContent value="deliverables" className="space-y-3 pt-4">
          <Button onClick={() => setDeliverableOpen(true)} className="h-11">
            <Plus className="size-4" aria-hidden="true" />
            تحویل‌دادنی جدید
          </Button>
          {deliverables.length === 0 ? (
            <EmptyState icon={FileStack} title="تحویل‌دادنی ثبت نشده" hint="خروجی‌های مشخص پروژه را تعریف کنید تا قابل اندازه‌گیری باشند." />
          ) : (
            <ul className="space-y-2">
              {deliverables.map((d: Deliverable) => {
                const linkedTask = tasks.find((t) => t.id === d.taskId);
                return (
                  <li key={d.id}>
                    <Card className="py-0">
                      <CardContent className="flex items-start justify-between gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <h3 className={`text-sm font-medium ${d.status === "DELIVERED" ? "text-muted-foreground line-through" : ""}`}>
                            {d.title}
                          </h3>
                          {d.description ? <p className="text-xs text-muted-foreground">{d.description}</p> : null}
                          {linkedTask ? (
                            <Link href="/tasks" className="text-xs text-primary underline-offset-4 hover:underline">
                              وظیفه مرتبط: {linkedTask.title}
                            </Link>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Badge variant={d.status === "DELIVERED" ? "secondary" : "outline"}>
                            {d.status === "DELIVERED" ? "تحویل‌شده" : "در انتظار"}
                          </Badge>
                          {d.status === "PENDING" ? (
                            <Button variant="ghost" size="sm" className="h-8" onClick={() => void deliverDeliverable(d.id)}>
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                              تحویل شد
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            onClick={() => setDeleteTarget({ kind: "deliverable", id: d.id, title: d.title })}
                            aria-label={`حذف ${d.title}`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        {/* Tasks */}
        <TabsContent value="tasks" className="space-y-3 pt-4">
          <Button asChild className="h-11">
            <Link href={`/tasks?projectId=${id}`}>
              <Plus className="size-4" aria-hidden="true" />
              وظیفه جدید
            </Link>
          </Button>
          {tasks.length === 0 ? (
            <EmptyState icon={ScrollText} title="وظیفه‌ای برای این پروژه ثبت نشده" hint="اولین وظیفه را بسازید تا پروژه حرکت کند." />
          ) : (
            <ul className="space-y-2">
              {tasks.map((t) => (
                <li key={t.id}>
                  <Link
                    href="/tasks"
                    className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors hover:bg-accent/10"
                  >
                    <div className="min-w-0">
                      <p className={`truncate text-sm font-medium ${t.status === "DONE" ? "text-muted-foreground" : ""}`}>
                        {t.title}
                      </p>
                      {t.dueDate ? (
                        <p className={`text-xs ${t.status !== "DONE" && t.status !== "CANCELLED" && isPastDate(t.dueDate) ? "text-destructive" : "text-muted-foreground"}`}>
                          موعد: {formatDateFa(t.dueDate, tz)}
                        </p>
                      ) : null}
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      <StatusBadge status={t.status} />
                      <ArrowLeft className="size-4 text-muted-foreground" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* Evidence */}
        <TabsContent value="evidence" className="space-y-3 pt-4">
          <Button onClick={() => setEvidenceOpen(true)} className="h-11">
            <Plus className="size-4" aria-hidden="true" />
            افزودن شواهد
          </Button>
          {evidence.length === 0 ? (
            <EmptyState
              icon={FileStack}
              title="شواهدی ثبت نشده"
              hint="هر پیشرفت واقعی را با شواهد مستند کنید؛ بدون شواهد، گزارش فقط ادعاست."
            />
          ) : (
            <ul className="space-y-2">
              {evidence.map((ev: EvidenceItem) => (
                <li key={ev.id}>
                  <Card className="py-0">
                    <CardContent className="flex items-start justify-between gap-3 p-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{evidenceTypeLabel(ev.type)}</Badge>
                          <h3 className="text-sm font-medium">{ev.title}</h3>
                        </div>
                        {ev.url ? (
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                            className="block truncate text-xs text-primary underline-offset-4 hover:underline"
                          >
                            {ev.url}
                          </a>
                        ) : null}
                        {ev.content ? <p className="text-xs text-muted-foreground">{ev.content}</p> : null}
                        <p className="text-xs text-muted-foreground">{formatDateTimeFa(ev.createdAt, tz)}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => setDeleteTarget({ kind: "evidence", id: ev.id, title: ev.title })}
                        aria-label={`حذف ${ev.title}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      {openMilestones.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {formatFa(openMilestones.length)} Milestone باز باقی مانده است.
        </p>
      ) : null}

      {/* Milestone dialog */}
      <Dialog open={milestoneOpen} onOpenChange={setMilestoneOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              Milestone جدید
              <VoiceGuide clip="project-detail-form" compact />
            </DialogTitle>
            <DialogDescription>نقطه‌ی عطف قابل بررسی با موعد مشخص.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addMilestone} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="milestone-title">عنوان</Label>
              <Input
                id="milestone-title"
                value={milestoneForm.title}
                onChange={(e) => setMilestoneForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="milestone-description">توضیح</Label>
              <Textarea
                id="milestone-description"
                value={milestoneForm.description}
                onChange={(e) => setMilestoneForm((p) => ({ ...p, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="milestone-due">موعد</Label>
              {/* Decision #64 — the user enters dates in the Jalali calendar. */}
              <JalaliDateInput
                id="milestone-due"
                mode="local"
                ariaLabel="موعد Milestone"
                value={milestoneForm.dueDate}
                onChange={(v) => setMilestoneForm((p) => ({ ...p, dueDate: v }))}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMilestoneOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={busy} className="h-11">
                افزودن
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deliverable dialog */}
      <Dialog open={deliverableOpen} onOpenChange={setDeliverableOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              تحویل‌دادنی جدید
              <VoiceGuide clip="project-detail-form" compact />
            </DialogTitle>
            <DialogDescription>خروجی مشخصی که در پایان باید تحویل شود.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addDeliverable} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="deliverable-title">عنوان</Label>
              <Input
                id="deliverable-title"
                value={deliverableForm.title}
                onChange={(e) => setDeliverableForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deliverable-description">توضیح</Label>
              <Textarea
                id="deliverable-description"
                value={deliverableForm.description}
                onChange={(e) => setDeliverableForm((p) => ({ ...p, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deliverable-task">وظیفه مرتبط (اختیاری)</Label>
              <Select
                value={deliverableForm.taskId || "NONE"}
                onValueChange={(v) => setDeliverableForm((p) => ({ ...p, taskId: v === "NONE" ? "" : v }))}
              >
                <SelectTrigger id="deliverable-task" className="w-full">
                  <SelectValue placeholder="بدون وظیفه" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">بدون وظیفه</SelectItem>
                  {tasks.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeliverableOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={busy} className="h-11">
                افزودن
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Evidence dialog */}
      <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              افزودن شواهد
              <VoiceGuide clip="project-detail-form" compact />
            </DialogTitle>
            <DialogDescription>مستندسازی پیشرفت واقعی پروژه.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addEvidence} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="evidence-type">نوع</Label>
              <Select
                value={evidenceForm.type}
                onValueChange={(v) => setEvidenceForm((p) => ({ ...p, type: v }))}
              >
                <SelectTrigger id="evidence-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVIDENCE_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="evidence-title">عنوان</Label>
              <Input
                id="evidence-title"
                value={evidenceForm.title}
                onChange={(e) => setEvidenceForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="evidence-url">آدرس (اختیاری)</Label>
              <Input
                id="evidence-url"
                dir="ltr"
                value={evidenceForm.url}
                onChange={(e) => setEvidenceForm((p) => ({ ...p, url: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="evidence-content">محتوا (اختیاری)</Label>
              <Textarea
                id="evidence-content"
                value={evidenceForm.content}
                onChange={(e) => setEvidenceForm((p) => ({ ...p, content: e.target.value }))}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEvidenceOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={busy} className="h-11">
                افزودن
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف مورد"
        description={`«${deleteTarget?.title ?? ""}» حذف می‌شود.`}
        confirmLabel="حذف"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
