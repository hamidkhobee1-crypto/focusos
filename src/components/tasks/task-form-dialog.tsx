"use client";

import * as React from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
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
import { JalaliDateInput } from "@/components/shared/jalali-date-input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/components/shared/api-client";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import {
  PRIORITY_LABELS,
  OPEN_TASK_STATUSES,
  isoToLocalInput,
  localInputToIso,
} from "@/components/shared/format";
import type {
  Project,
  ProjectBundle,
  ProjectMilestone,
  Task,
  TaskDependencyDto,
  TaskPriority,
} from "@/components/shared/api-types";

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: Task | null;
  projects: Project[];
  tasks: Task[];
  defaultProjectId?: string;
  onSaved: () => void | Promise<void>;
}

interface FormState {
  title: string;
  description: string;
  projectId: string;
  milestoneId: string;
  priority: TaskPriority;
  estimatedMinutes: string;
  startDate: string;
  dueDate: string;
  acceptanceCriteria: string;
}

function emptyForm(defaultProjectId: string): FormState {
  return {
    title: "",
    description: "",
    projectId: defaultProjectId,
    milestoneId: "",
    priority: "MEDIUM",
    estimatedMinutes: "30",
    startDate: "",
    dueDate: "",
    acceptanceCriteria: "",
  };
}

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  projects,
  tasks,
  defaultProjectId = "",
  onSaved,
}: TaskFormDialogProps) {
  const [form, setForm] = React.useState<FormState>(emptyForm(defaultProjectId));
  const [milestonesByProject, setMilestonesByProject] = React.useState<Record<string, ProjectMilestone[]>>({});
  const [milestonesLoading, setMilestonesLoading] = React.useState(false);
  const [dependencies, setDependencies] = React.useState<TaskDependencyDto[]>([]);
  const [depToAdd, setDepToAdd] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const fetchMilestones = React.useCallback(async (projectId: string) => {
    if (!projectId) return;
    setMilestonesLoading(true);
    try {
      const bundle = await api<ProjectBundle>(`/api/projects/${projectId}`);
      setMilestonesByProject((prev) => ({ ...prev, [projectId]: bundle.milestones ?? [] }));
    } catch {
      setMilestonesByProject((prev) => ({ ...prev, [projectId]: [] }));
    } finally {
      setMilestonesLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    if (task) {
      setForm({
        title: task.title,
        description: task.description,
        projectId: task.projectId,
        milestoneId: task.milestoneId ?? "",
        priority: task.priority,
        estimatedMinutes: String(task.estimatedMinutes),
        startDate: isoToLocalInput(task.startDate),
        dueDate: isoToLocalInput(task.dueDate),
        acceptanceCriteria: task.acceptanceCriteria,
      });
      void fetchMilestones(task.projectId);
      void (async () => {
        try {
          const deps = await api<{ dependencies: TaskDependencyDto[] }>(`/api/tasks/${task.id}/dependencies`);
          setDependencies(Array.isArray(deps?.dependencies) ? deps.dependencies : []);
        } catch {
          setDependencies([]);
        }
      })();
    } else {
      setForm(emptyForm(defaultProjectId));
      setDependencies([]);
      if (defaultProjectId) void fetchMilestones(defaultProjectId);
    }
  }, [open, task, defaultProjectId, fetchMilestones]);

  const projectMilestones = form.projectId ? (milestonesByProject[form.projectId] ?? []) : [];

  const changeProject = (projectId: string) => {
    setForm((prev) => ({ ...prev, projectId, milestoneId: "" }));
    void fetchMilestones(projectId);
  };

  const addDependency = async () => {
    if (!task || !depToAdd) return;
    try {
      await api(`/api/tasks/${task.id}/dependencies`, {
        method: "POST",
        body: JSON.stringify({ dependsOnTaskId: depToAdd }),
      });
      const deps = await api<{ dependencies: TaskDependencyDto[] }>(`/api/tasks/${task.id}/dependencies`);
      setDependencies(Array.isArray(deps?.dependencies) ? deps.dependencies : []);
      setDepToAdd("");
      toast.success("وابستگی اضافه شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const removeDependency = async (dependsOnTaskId: string) => {
    if (!task) return;
    try {
      await api(`/api/tasks/${task.id}/dependencies?dependsOnTaskId=${dependsOnTaskId}`, {
        method: "DELETE",
      });
      setDependencies((prev) => prev.filter((d) => d.dependsOnTaskId !== dependsOnTaskId));
      toast.success("وابستگی حذف شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const depTitle = (dep: TaskDependencyDto): string => {
    const obj = dep.dependsOn ?? dep.dependsOnTask ?? null;
    if (obj && typeof obj === "object" && "title" in obj) return String(obj.title);
    const candidate = tasks.find((t) => t.id === dep.dependsOnTaskId);
    return candidate?.title ?? dep.dependsOnTaskId;
  };

  const dependencyCandidates = tasks.filter(
    (t) =>
      OPEN_TASK_STATUSES.includes(t.status as (typeof OPEN_TASK_STATUSES)[number]) &&
      t.id !== task?.id &&
      !dependencies.some((d) => d.dependsOnTaskId === t.id)
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("عنوان وظیفه الزامی است.");
      return;
    }
    if (!form.projectId) {
      toast.error("انتخاب پروژه الزامی است.");
      return;
    }
    const minutes = Number(form.estimatedMinutes);
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > 1200) {
      toast.error("زمان تخمینی باید بین ۵ تا ۱۲۰۰ دقیقه باشد.");
      return;
    }
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      description: form.description,
      projectId: form.projectId,
      milestoneId: form.milestoneId || null,
      priority: form.priority,
      estimatedMinutes: Math.round(minutes),
      startDate: localInputToIso(form.startDate),
      dueDate: localInputToIso(form.dueDate),
      acceptanceCriteria: form.acceptanceCriteria,
    };
    setSaving(true);
    try {
      if (task) {
        await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("وظیفه ذخیره شد");
      } else {
        await api<Task>("/api/tasks", { method: "POST", body: JSON.stringify(payload) });
        toast.success("وظیفه ساخته شد");
      }
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {task ? "ویرایش وظیفه" : "وظیفه جدید"}
            <VoiceGuide clip="tasks-form" compact />
          </DialogTitle>
          <DialogDescription>وظیفه‌ی کوچک و مشخص بسازید؛ معیار پذیرش را از ابتدا تعریف کنید.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {/* Decision #40 — smart-fill draft for the new-task form (editable). */}
          {!task ? (
            <SmartFillButton
              kind="task"
              projectId={form.projectId || undefined}
              formHint={form.title}
              onApply={(fields) =>
                setForm((p) => ({
                  ...p,
                  title:
                    typeof fields.title === "string" && fields.title.trim()
                      ? fields.title
                      : p.title,
                  priority: (["CRITICAL", "HIGH", "MEDIUM", "LOW"] as readonly string[]).includes(
                    String(fields.priority)
                  )
                    ? (String(fields.priority) as TaskPriority)
                    : p.priority,
                  estimatedMinutes:
                    typeof fields.estimatedMinutes === "number"
                      ? String(Math.max(5, Math.min(1200, Math.round(fields.estimatedMinutes))))
                      : p.estimatedMinutes,
                  acceptanceCriteria:
                    typeof fields.acceptanceCriteria === "string" && fields.acceptanceCriteria
                      ? fields.acceptanceCriteria
                      : p.acceptanceCriteria,
                }))
              }
            />
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="task-title">عنوان</Label>
            <Input
              id="task-title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="task-description">توضیح</Label>
            <Textarea
              id="task-description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              rows={2}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="task-project">پروژه</Label>
              <Select value={form.projectId} onValueChange={changeProject}>
                <SelectTrigger id="task-project" className="w-full">
                  <SelectValue placeholder="انتخاب پروژه" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-milestone">نقطهٔ عطف (اختیاری)</Label>
              <Select
                value={form.milestoneId || "NONE"}
                onValueChange={(v) => setForm((p) => ({ ...p, milestoneId: v === "NONE" ? "" : v }))}
                disabled={!form.projectId || milestonesLoading}
              >
                <SelectTrigger id="task-milestone" className="w-full">
                  <SelectValue placeholder={milestonesLoading ? "در حال بارگذاری..." : "بدون نقطهٔ عطف"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">بدون نقطهٔ عطف</SelectItem>
                  {projectMilestones.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-priority">اولویت</Label>
              <Select
                value={form.priority}
                onValueChange={(v) => setForm((p) => ({ ...p, priority: v as TaskPriority }))}
              >
                <SelectTrigger id="task-priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-estimated">زمان تخمینی (دقیقه، ۵ تا ۱۲۰۰)</Label>
              <Input
                id="task-estimated"
                type="number"
                min={5}
                max={1200}
                step={5}
                value={form.estimatedMinutes}
                onChange={(e) => setForm((p) => ({ ...p, estimatedMinutes: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-startdate">تاریخ شروع (اختیاری)</Label>
              {/* Decision #64 — the user enters dates in the Jalali calendar. */}
              <JalaliDateInput
                id="task-startdate"
                mode="local"
                ariaLabel="تاریخ شروع"
                value={form.startDate}
                onChange={(v) => setForm((p) => ({ ...p, startDate: v }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="task-duedate">موعد (اختیاری)</Label>
              {/* Decision #64 — the user enters dates in the Jalali calendar. */}
              <JalaliDateInput
                id="task-duedate"
                mode="local"
                ariaLabel="موعد انجام"
                value={form.dueDate}
                onChange={(v) => setForm((p) => ({ ...p, dueDate: v }))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="task-acceptance">معیار پذیرش</Label>
            <Textarea
              id="task-acceptance"
              value={form.acceptanceCriteria}
              onChange={(e) => setForm((p) => ({ ...p, acceptanceCriteria: e.target.value }))}
              rows={2}
              placeholder="چه شرطی وظیفه را «انجام‌شده» می‌کند؟"
            />
          </div>

          {task ? (
            <>
              <Separator />
              <div className="space-y-3">
                <Label>وابستگی‌ها</Label>
                {dependencies.length > 0 ? (
                  <ul className="space-y-2">
                    {dependencies.map((dep) => (
                      <li key={dep.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                        <span className="min-w-0 truncate text-sm">{depTitle(dep)}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => void removeDependency(dep.dependsOnTaskId)}
                          aria-label="حذف وابستگی"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">این وظیفه به هیچ وظیفه‌ی دیگری وابسته نیست.</p>
                )}
                <div className="flex gap-2">
                  <Select value={depToAdd} onValueChange={setDepToAdd}>
                    <SelectTrigger className="h-11 w-full" aria-label="وظیفه وابسته">
                      <SelectValue placeholder="انتخاب وظیفه‌ی پیش‌نیاز" />
                    </SelectTrigger>
                    <SelectContent>
                      {dependencyCandidates.length === 0 ? (
                        <SelectItem value="EMPTY" disabled>
                          وظیفه‌ی بازی برای وابستگی وجود ندارد
                        </SelectItem>
                      ) : (
                        dependencyCandidates.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void addDependency()}
                    disabled={!depToAdd}
                    className="h-11 shrink-0"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    افزودن
                  </Button>
                </div>
              </div>
            </>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              انصراف
            </Button>
            <Button type="submit" disabled={saving} className="h-11">
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {task ? "ذخیره تغییرات" : "ساخت وظیفه"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
