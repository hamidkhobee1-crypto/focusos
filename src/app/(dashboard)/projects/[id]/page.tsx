"use client";

import * as React from "react";
import Link from "next/link";
import { use } from "react";
import {
  ArrowLeft,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileStack,
  Flag,
  Loader2,
  Megaphone,
  MessagesSquare,
  Plus,
  RefreshCw,
  Rocket,
  Route,
  Scale,
  ScrollText,
  Swords,
  Target,
  Trash2,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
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
import { ActionResourcesBlock } from "@/components/shared/action-resources-block";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { api } from "@/components/shared/api-client";
import { cn } from "@/lib/utils";
import { useSettings } from "@/components/shared/settings-context";
import { ProjectActionButtons } from "@/components/projects/project-actions";
import {
  CRITIQUE_STANCES,
  DEFENSE_STANCES,
  EMPTY_LAUNCH_FORM,
  LAUNCH_KIND_META,
  MARKETING_PRESETS,
  LaunchSectionCard,
} from "@/components/projects/launch-section";
import type { LaunchFormState } from "@/components/projects/launch-section";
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
  LaunchItem,
  LaunchItemKind,
  LaunchOverview,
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
  const [deleteTarget, setDeleteTarget] = React.useState<{ kind: "goal" | "milestone" | "phase" | "deliverable" | "evidence" | "launch"; id: string; title: string } | null>(null);

  // ── Wave #65 — «بعد از ساخت» (post-launch) ──
  const [activeTab, setActiveTab] = React.useState("goals");
  const [launchData, setLaunchData] = React.useState<LaunchOverview | null>(null);
  const [launchBusy, setLaunchBusy] = React.useState(false);
  const [launchDialogKind, setLaunchDialogKind] = React.useState<LaunchItemKind | null>(null);
  const [launchForm, setLaunchForm] = React.useState<LaunchFormState>(EMPTY_LAUNCH_FORM);
  const [tabCompleteOpen, setTabCompleteOpen] = React.useState(false);
  const [tabCompleteReason, setTabCompleteReason] = React.useState("");
  const [tabCompleteBusy, setTabCompleteBusy] = React.useState(false);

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
      toast.error("عنوان نقطهٔ عطف الزامی است.");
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

  /* ── Wave #65 — post-launch handlers ── */

  const loadLaunch = React.useCallback(async () => {
    try {
      const data = await api<LaunchOverview>(`/api/projects/${id}/launch`);
      setLaunchData(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  }, [id]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { kind, id: childId } = deleteTarget;
    const url =
      kind === "evidence"
        ? `/api/evidence/${childId}`
        : kind === "launch"
          ? `/api/projects/${id}/launch/${childId}`
          : childUrl(`${kind}s`, childId);
    await api(url, { method: "DELETE" });
    toast.success("حذف شد");
    setDeleteTarget(null);
    await refetch();
    if (kind === "launch") await loadLaunch();
  };

  const openLaunchDialog = (kind: LaunchItemKind, prefill?: Partial<LaunchFormState>) => {
    setLaunchForm({ ...EMPTY_LAUNCH_FORM, ...prefill });
    setLaunchDialogKind(kind);
  };

  const submitLaunchItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!launchDialogKind) return;
    if (launchForm.title.trim().length < 2) {
      toast.error("عنوان الزامی است.");
      return;
    }
    setLaunchBusy(true);
    try {
      await api(`/api/projects/${id}/launch`, {
        method: "POST",
        body: JSON.stringify({
          kind: launchDialogKind,
          stance: launchForm.stance,
          title: launchForm.title.trim(),
          detail: launchForm.detail,
          action: launchForm.action,
          ...(launchForm.sourceUrl.trim() ? { sourceUrl: launchForm.sourceUrl.trim() } : {}),
        }),
      });
      toast.success("ثبت شد — قانون: هیچ‌چیز بی‌جواب نمی‌ماند");
      setLaunchDialogKind(null);
      setLaunchForm(EMPTY_LAUNCH_FORM);
      await loadLaunch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLaunchBusy(false);
    }
  };

  const toggleLaunchItem = async (itemId: string, done: boolean) => {
    try {
      await api(`/api/projects/${id}/launch/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: done ? "DONE" : "OPEN" }),
      });
      await loadLaunch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const submitTabComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tabCompleteReason.trim().length < 5) {
      toast.error("ثبت دلیل پایان ساخت الزامی است.");
      return;
    }
    setTabCompleteBusy(true);
    try {
      await api(`/api/projects/${id}/complete`, {
        method: "POST",
        body: JSON.stringify({ reason: tabCompleteReason.trim() }),
      });
      toast.success("پروژه وارد فاز پس از انتشار شد");
      setTabCompleteOpen(false);
      setTabCompleteReason("");
      await refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setTabCompleteBusy(false);
    }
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

  const { project, goals, milestones, phases, deliverables, tasks, evidence, launchItems } = bundle;
  const openMilestones = milestones.filter((m) => m.status === "OPEN");
  const currency = settings?.currency ?? "TOMAN"; // wave #85 — Toman, never Rial
  const deleteLaunch = (itemId: string, title: string) => setDeleteTarget({ kind: "launch", id: itemId, title });
  const dialogActionLabel =
    launchDialogKind === "CRITIQUE"
      ? "راه رفع عیب (برای ضعف/تهدید)"
      : launchDialogKind === "DEFENSE"
        ? "پاسخ / راه‌حل"
        : "قدم بعدی (اختیاری)";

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

      {/* Tabs — the post-launch overview (defense-agenda stats) is fetched
          when the tab is actually opened: one project view should not pay
          for it by default, and re-opening acts as a refresh. */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          setActiveTab(v);
          if (v === "post-launch") void loadLaunch();
        }}
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="goals">اهداف ({formatFa(goals.length)})</TabsTrigger>
          <TabsTrigger value="milestones">نقاط عطف ({formatFa(milestones.length)})</TabsTrigger>
          <TabsTrigger value="phases">فازها ({formatFa(phases.length)})</TabsTrigger>
          <TabsTrigger value="deliverables">تحویل‌دادنی‌ها ({formatFa(deliverables.length)})</TabsTrigger>
          <TabsTrigger value="tasks">وظایف ({formatFa(tasks.length)})</TabsTrigger>
          <TabsTrigger value="evidence">شواهد ({formatFa(evidence.length)})</TabsTrigger>
          <TabsTrigger value="post-launch">بعد از ساخت ({formatFa(launchItems.length)})</TabsTrigger>
        </TabsList>

        {/* Goals */}
        <TabsContent value="goals" className="space-y-3 pt-4">
          <div className="flex flex-wrap gap-2">
            <Input
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="عنوان هدف جدید..."
              aria-label="عنوان هدف"
              className="h-11 min-w-40 flex-1"
            />
            {/* Wave 72 — «دریافت هوشمند» in افزودن هدف too: a grounded,
                measurable goal title, editable before saving. */}
            <SmartFillButton
              kind="goal"
              projectId={id}
              formHint={goalTitle}
              onApply={(fields) => {
                if (typeof fields.title === "string" && fields.title.trim()) {
                  setGoalTitle(fields.title);
                }
              }}
              className="shrink-0"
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
            نقطهٔ عطف جدید
          </Button>
          {milestones.length === 0 ? (
            <EmptyState icon={Flag} title="نقطهٔ عطفی ثبت نشده" hint="نقاط عطف پروژه را با موعد مشخص تعریف کنید." />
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
              className="h-11 min-w-40 flex-1"
            />
            {/* Wave 72 — «دریافت هوشمند» drafts the next phase title; the
                order number stays the user's own ordering. */}
            <SmartFillButton
              kind="phase"
              projectId={id}
              formHint={phaseTitle}
              onApply={(fields) => {
                if (typeof fields.title === "string" && fields.title.trim()) {
                  setPhaseTitle(fields.title);
                }
              }}
              className="shrink-0"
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

        {/* Wave #65 — «بعد از ساخت»: the execution system does not end when
            the build ends. Income & sales, marketing & advertising, critique
            & the defense-meeting structure, the continue/stop question,
            defect-fixing & efficiency and the honest competitive strategy. */}
        <TabsContent value="post-launch" className="space-y-4 pt-4">
          {project.status === "COMPLETED" ? (
            <Card className="py-0">
              <CardContent className="flex flex-wrap items-center gap-2 p-4">
                <Badge className="gap-1">
                  <Rocket className="size-3" aria-hidden="true" />
                  فاز پس از انتشار
                </Badge>
                <p className="text-xs text-muted-foreground">
                  پایان ساخت: {project.launchedAt ? formatDateFa(project.launchedAt, tz) : "—"} — دلیل پایان در دفتر تصمیم‌ها (نوع EXIT) ثبت است و ادامهٔ کار همین‌جا پیگیری می‌شود.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="py-0">
              <CardContent className="space-y-3 p-4">
                <p className="text-sm text-muted-foreground">
                  فاز ساخت هنوز کامل‌شده اعلام نشده است. «پایان ساخت» یک تصمیم واقعی است — نه محو شدن: دلیلش در دفتر تصمیم‌ها ثبت می‌شود و بعدش (درآمد و فروش، معرفی و تبلیغات، نقد و جلسهٔ دفاع، ادامه یا توقف) همین‌جا اجرا می‌شود.
                </p>
                {project.role === "MAIN" ? (
                  <Button onClick={() => setTabCompleteOpen(true)} className="h-11">
                    <Rocket className="size-4" aria-hidden="true" />
                    پایان ساخت و ورود به فاز پس از انتشار
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          )}

          {/* Defense agenda — real ledger numbers only (law: بر داده تصمیم بگیرید) */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                جلسهٔ دفاع — با اعداد واقعی دفترچه
                <VoiceGuide clip="project-detail" compact />
              </CardTitle>
              <CardDescription>
                هیچ عددی اینجا ساخته نمی‌شود: امتیاز از موتور امتیازدهی ایدهٔ متصل، پول از ماژول مالی، بقیه از وظایف، شواهد و ریسک‌های همین پروژه.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!launchData ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                      { label: "امتیاز ایدهٔ متصل", value: launchData.stats.ideaScore !== null ? formatFa(launchData.stats.ideaScore) : "ثبت نشده" },
                      { label: "وظایف انجام‌شده", value: `${formatFa(launchData.stats.tasksDone)} از ${formatFa(launchData.stats.tasksTotal)}` },
                      { label: "شواهد ثبت‌شده", value: formatFa(launchData.stats.evidenceCount) },
                      { label: "ریسک‌های باز", value: formatFa(launchData.stats.openRisks) },
                      { label: "درآمد واقعی دریافتی", value: `${formatFa(launchData.stats.receivedRevenue)} ${currency}` },
                      { label: "سود خالص واقعی", value: `${formatFa(launchData.stats.netProfit)} ${currency}` },
                      // P1-W4 wave 0.33.0 — the structured feedback loop joins the
                      // agenda: real CustomerFeedback rows read through the
                      // customers' own attribution paths — nothing invented.
                      { label: "بازخورد ساختاریافتهٔ مشتریان", value: formatFa(launchData.customerFeedback.total) },
                    ].map((tile) => (
                      <div key={tile.label} className="rounded-lg border bg-muted/30 p-3">
                        <p className="text-xs text-muted-foreground">{tile.label}</p>
                        <p className="mt-1 text-sm font-semibold tabular-nums">{tile.value}</p>
                      </div>
                    ))}
                  </div>
                  <div>
                    <p className="text-sm font-medium">ساختار پیشنهادی جلسهٔ دفاع</p>
                    <ol className="mt-1 list-inside list-decimal space-y-1 text-sm text-muted-foreground">
                      <li>مسئله و راه‌حل — از پروفایل ایدهٔ متصل بگو، نه از حافظه.</li>
                      <li>شواهد اجرا — {formatFa(launchData.stats.evidenceCount)} شواهد واقعی همین‌جا موجود است.</li>
                      <li>اعداد مالی — دریافتی، هزینهٔ واقعی و سود خالص بالا؛ بالقوه و تخمینی جدا می‌مانند.</li>
                      <li>بازخورد واقعی مشتریان — {formatFa(launchData.customerFeedback.total)} بازخورد ساختاریافتهٔ پس از فروش در دفتر ثبت شده است ({formatFa(launchData.customerFeedback.withChangeProposal)} با پیشنهاد تغییر).</li>
                      <li>نقد و پاسخ‌ها — هر نقطهٔ ضعف باید «راه رفع عیب» داشته باشد.</li>
                      <li>تصمیم ادامه یا توقف — با دلیل ثبت‌شده، نه با احساس.</li>
                    </ol>
                  </div>
                  {launchData.stats.unanswered > 0 ? (
                    <p className="text-xs font-medium text-destructive">
                      {formatFa(launchData.stats.unanswered)} مورد «چرا توقف / ضعف / پرسش» بدون پاسخ مانده است — قانون: هیچ‌چیز بی‌جواب نمی‌ماند.
                    </p>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <LaunchSectionCard
            kind="SALES"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "SALES")}
            onAdd={() => openLaunchDialog("SALES")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
            extra={
              !launchData ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      { label: "دریافتی واقعی", value: launchData.stats.receivedRevenue },
                      { label: "در انتظار دریافت", value: launchData.stats.pendingReceivables },
                      { label: "درآمد تخمینی", value: launchData.stats.estimatedRevenue },
                      { label: "درآمد بالقوه", value: launchData.stats.potentialRevenue },
                      { label: "هزینهٔ واقعی", value: launchData.stats.actualExpenses },
                      { label: "سود خالص", value: launchData.stats.netProfit },
                    ].map((tile) => (
                      <div key={tile.label} className="rounded-lg border bg-muted/30 p-2.5">
                        <p className="text-[11px] text-muted-foreground">{tile.label}</p>
                        <p className="text-sm font-semibold tabular-nums">{formatFa(tile.value)} {currency}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    ثبت فروش و هزینه از مسیر ماژول <Link href="/finance" className="text-primary underline-offset-4 hover:underline">مالی</Link> انجام می‌شود؛ اعداد بالا عین همان دفتر است — بدون هیچ رقم دست‌ساز.
                  </p>
                </div>
              )
            }
          />

          <LaunchSectionCard
            kind="MARKETING"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "MARKETING")}
            onAdd={() => openLaunchDialog("MARKETING")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
            extra={
              <div className="flex flex-wrap gap-2">
                {MARKETING_PRESETS.map((preset) => (
                  <Button
                    key={preset.title}
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() => openLaunchDialog("MARKETING", preset)}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {preset.title}
                  </Button>
                ))}
              </div>
            }
          />

          <LaunchSectionCard
            kind="ROADMAP"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "ROADMAP")}
            onAdd={() => openLaunchDialog("ROADMAP")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
          />

          <LaunchSectionCard
            kind="CRITIQUE"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "CRITIQUE")}
            onAdd={() => openLaunchDialog("CRITIQUE")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
            extra={
              !launchData ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                // P1-W4 wave 0.33.0 — the structured customer feedback loop is
                // finally wired into the critique section: real customer words
                // (and their change proposals) stand beside the self-written
                // SWOT items, exactly as recorded in the customers desk.
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    حلقهٔ بازخورد مشتریان (پس از فروش) — {formatFa(launchData.customerFeedback.total)} بازخورد ساختاریافته به این پروژه یا فرصت‌های ایدهٔ متصلش منتسب است ({formatFa(launchData.customerFeedback.withChangeProposal)} با پیشنهاد تغییر).
                  </p>
                  {launchData.customerFeedback.recent.length ? (
                    <ul className="space-y-1.5">
                      {launchData.customerFeedback.recent.map((f) => (
                        <li key={f.id} className="rounded-md border bg-muted/30 px-2.5 py-2 text-xs leading-5">
                          <span className="font-medium">{f.customerName}</span>
                          {f.opportunityTitle ? <span className="text-muted-foreground"> — فرصت: {f.opportunityTitle}</span> : null}
                          <span className="text-muted-foreground"> · {formatDateTimeFa(f.occurredAt ?? f.createdAt, tz)}</span>
                          <p className="mt-0.5">{f.summary}</p>
                          {f.changeProposal.trim() ? (
                            <p className="mt-0.5 font-medium text-emerald-700 dark:text-emerald-400">پیشنهاد تغییر: {f.changeProposal}</p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      هنوز بازخورد ساختاریافته‌ای ثبت نشده است — بدون بازخورد واقعی مشتری، ستون نقد فقط از درون خودت تغذیه می‌شود.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    ثبت بازخورد از مسیر دفتر مشتریان انجام می‌شود: {" "}
                    <Link href="/finance?tab=customers" className="text-primary underline-offset-4 hover:underline">دفتر مشتریان</Link>.
                  </p>
                </div>
              )
            }
          />

          <LaunchSectionCard
            kind="DEFENSE"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "DEFENSE")}
            onAdd={() => openLaunchDialog("DEFENSE")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
          />

          <LaunchSectionCard
            kind="IMPROVEMENT"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "IMPROVEMENT")}
            onAdd={() => openLaunchDialog("IMPROVEMENT")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
          />

          <LaunchSectionCard
            kind="COMPETITOR"
            tz={tz}
            items={launchItems.filter((i) => i.kind === "COMPETITOR")}
            onAdd={() => openLaunchDialog("COMPETITOR")}
            onToggle={toggleLaunchItem}
            onDelete={deleteLaunch}
          />
        </TabsContent>
      </Tabs>

      {openMilestones.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {formatFa(openMilestones.length)} نقطهٔ عطف باز باقی مانده است.
        </p>
      ) : null}

      {/* Wave #65 — post-launch item dialog (one dialog, seven kinds; stance
          select appears only for CRITIQUE/DEFENSE) */}
      <Dialog open={launchDialogKind !== null} onOpenChange={(open) => !open && setLaunchDialogKind(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              افزودن به «بعد از ساخت»{launchDialogKind ? ` — ${LAUNCH_KIND_META[launchDialogKind].label}` : ""}
              <VoiceGuide clip="project-detail-form" compact />
            </DialogTitle>
            <DialogDescription>
              {launchDialogKind ? LAUNCH_KIND_META[launchDialogKind].hint : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitLaunchItem} className="space-y-4">
            {launchDialogKind === "CRITIQUE" ? (
              <div className="space-y-2">
                <Label htmlFor="launch-stance">نوع نقد</Label>
                <Select
                  value={launchForm.stance || "NONE"}
                  onValueChange={(v) => setLaunchForm((p) => ({ ...p, stance: v === "NONE" ? "" : v }))}
                >
                  <SelectTrigger id="launch-stance" className="w-full">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون برچسب</SelectItem>
                    {CRITIQUE_STANCES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {launchDialogKind === "DEFENSE" ? (
              <div className="space-y-2">
                <Label htmlFor="launch-stance-defense">نوع مورد دفاع</Label>
                <Select
                  value={launchForm.stance || "NONE"}
                  onValueChange={(v) => setLaunchForm((p) => ({ ...p, stance: v === "NONE" ? "" : v }))}
                >
                  <SelectTrigger id="launch-stance-defense" className="w-full">
                    <SelectValue placeholder="انتخاب کنید" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون برچسب</SelectItem>
                    {DEFENSE_STANCES.map((s) => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="launch-title">عنوان</Label>
              <Input
                id="launch-title"
                value={launchForm.title}
                onChange={(e) => setLaunchForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="launch-detail">توضیح</Label>
              <Textarea
                id="launch-detail"
                value={launchForm.detail}
                onChange={(e) => setLaunchForm((p) => ({ ...p, detail: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="launch-action">{dialogActionLabel}</Label>
              <Textarea
                id="launch-action"
                value={launchForm.action}
                onChange={(e) => setLaunchForm((p) => ({ ...p, action: e.target.value }))}
                rows={2}
                placeholder="چطور انجامش می‌دهی؟ گام مشخص بنویس."
              />
              <p className="text-xs text-muted-foreground">
                قانون «هیچ‌چیز بی‌جواب نمی‌ماند»: ضعف، تهدید و پرسشِ بدون پاسخ در فهرست با نشان «بی‌پاسخ» پرچم می‌شوند.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="launch-url">لینک منبع (اختیاری)</Label>
              <Input
                id="launch-url"
                dir="ltr"
                value={launchForm.sourceUrl}
                onChange={(e) => setLaunchForm((p) => ({ ...p, sourceUrl: e.target.value }))}
                placeholder="https://..."
              />
              <p className="text-xs text-muted-foreground">
                لینک را فقط وقتی بگذار که خودت محتوایش را دیده‌ای؛ خالی یعنی صادقانه بررسی‌نشده.
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLaunchDialogKind(null)}>
                انصراف
              </Button>
              <Button type="submit" disabled={launchBusy} className="h-11">
                {launchBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ثبت
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Wave #65 — complete-the-build from inside the post-launch tab */}
      <Dialog open={tabCompleteOpen} onOpenChange={setTabCompleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              پایان ساخت پروژه
              <VoiceGuide clip="projects" compact />
            </DialogTitle>
            <DialogDescription>
              دلیل پایان ساخت در دفتر تصمیم‌ها با نوع EXIT ثبت می‌شود؛ پروژه وارد فاز پس از انتشار می‌شود و جای پروژهٔ اصلی آزاد می‌شود.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitTabComplete} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tab-complete-reason">دلیل پایان ساخت</Label>
              {/* Wave 72 — the same «دریافت هوشمند» control as the header dialog. */}
              <SmartFillButton
                kind="complete-reason"
                projectId={id}
                formHint={tabCompleteReason}
                onApply={(fields) => {
                  if (typeof fields.reason === "string" && fields.reason.trim()) {
                    setTabCompleteReason(fields.reason);
                  }
                }}
                className="w-full"
              />
              <Textarea
                id="tab-complete-reason"
                value={tabCompleteReason}
                onChange={(e) => setTabCompleteReason(e.target.value)}
                rows={3}
                placeholder="چرا اکنون فاز ساخت را کامل‌شده اعلام می‌کنید؟ (حداقل ۵ نویسه)"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTabCompleteOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" disabled={tabCompleteBusy} className="h-11">
                {tabCompleteBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Rocket className="size-4" aria-hidden="true" />}
                ورود به فاز پس از انتشار
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Milestone dialog */}
      <Dialog open={milestoneOpen} onOpenChange={setMilestoneOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              نقطهٔ عطف جدید
              <VoiceGuide clip="project-detail-form" compact />
            </DialogTitle>
            <DialogDescription>نقطه‌ی عطف قابل بررسی با موعد مشخص.</DialogDescription>
          </DialogHeader>
          <form onSubmit={addMilestone} className="space-y-4">
            {/* Wave 72 — «دریافت هوشمند»: title + description draft; the
                due date stays in the user's Jalali picker. */}
            <SmartFillButton
              kind="milestone"
              projectId={id}
              formHint={milestoneForm.title}
              onApply={(fields) =>
                setMilestoneForm((p) => ({
                  ...p,
                  title: typeof fields.title === "string" && fields.title.trim() ? fields.title : p.title,
                  description: typeof fields.description === "string" ? fields.description : p.description,
                }))
              }
              className="w-full"
            />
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
                ariaLabel="موعد نقطهٔ عطف"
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
            {/* Wave 72 — «دریافت هوشمند»: title + description draft; the task
                link stays the user's own choice. */}
            <SmartFillButton
              kind="deliverable"
              projectId={id}
              formHint={deliverableForm.title}
              onApply={(fields) =>
                setDeliverableForm((p) => ({
                  ...p,
                  title: typeof fields.title === "string" && fields.title.trim() ? fields.title : p.title,
                  description: typeof fields.description === "string" ? fields.description : p.description,
                }))
              }
              className="w-full"
            />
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
