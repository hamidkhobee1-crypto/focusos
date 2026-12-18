"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ListChecks,
  Loader2,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { Pager, type PagerInfo } from "@/components/shared/pager";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PauseDialog } from "@/components/shared/pause-dialog";
import type { PauseCategory } from "@/lib/pause-constants";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api } from "@/components/shared/api-client";
import { useSettings } from "@/components/shared/settings-context";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { CompleteTaskDialog } from "@/components/tasks/complete-task-dialog";
import { TimeLogDialog } from "@/components/tasks/time-log-dialog";
import {
  PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  TASK_STATUS_ORDER,
  formatFa,
  formatDateFa,
  formatMinutes,
  isPastDate,
} from "@/components/shared/format";
import type { TaskSuggestions } from "@/lib/ai/helpers";
import type {
  ChecklistItem,
  Project,
  ProjectsListResponse,
  Task,
  TaskStatus,
} from "@/components/shared/api-types";

function TasksPageInner() {
  const searchParams = useSearchParams();
  const { settings } = useSettings();
  const tz = settings?.timezone ?? "Asia/Tehran";

  const [projects, setProjects] = React.useState<Project[]>([]);
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [hasMoreTasks, setHasMoreTasks] = React.useState(false);
  const [taskPage, setTaskPage] = React.useState(1);
  const [taskPager, setTaskPager] = React.useState<PagerInfo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [projectIdFilter, setProjectIdFilter] = React.useState(searchParams.get("projectId") ?? "ALL");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const q = useDebouncedValue(searchInput, 300);
  const [view, setView] = React.useState<"list" | "kanban">("list");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [checklistText, setChecklistText] = React.useState("");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingTask, setEditingTask] = React.useState<Task | null>(null);
  const [completeTask, setCompleteTask] = React.useState<Task | null>(null);
  const [timeLogTask, setTimeLogTask] = React.useState<Task | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Task | null>(null);
  // Wave #80 — the pause ledger dialog state (BLOCKED always asks WHY).
  const [pauseTask, setPauseTask] = React.useState<Task | null>(null);
  const [pauseBusy, setPauseBusy] = React.useState(false);
  const [suggestOpen, setSuggestOpen] = React.useState(false);
  const [suggestProjectId, setSuggestProjectId] = React.useState("");
  const [suggesting, setSuggesting] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<TaskSuggestions["tasks"]>([]);
  const [suggestNote, setSuggestNote] = React.useState("");
  const [addedTitles, setAddedTitles] = React.useState<ReadonlySet<string>>(new Set());
  const [addingTitle, setAddingTitle] = React.useState<string | null>(null);

  const loadProjects = React.useCallback(async () => {
    try {
      const data = await api<ProjectsListResponse>("/api/projects");
      setProjects(Array.isArray(data.projects) ? data.projects : []);
    } catch {
      setProjects([]);
    }
  }, []);

  const loadTasks = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (projectIdFilter !== "ALL") params.set("projectId", projectIdFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (priorityFilter !== "ALL") params.set("priority", priorityFilter);
      if (q.trim()) params.set("q", q.trim());
      // Phase F: real pagination — the UI always requests a page so older
      // records stay reachable without the backup export.
      params.set("page", String(taskPage));
      params.set("pageSize", "50");
      const data = await api<{ tasks: Task[]; hasMore?: boolean; page?: number; pageSize?: number; total?: number }>(`/api/tasks${params.toString() ? `?${params.toString()}` : ""}`);
      setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
      setHasMoreTasks(data?.hasMore === true);
      setTaskPager(
        typeof data?.page === "number"
          ? {
              page: data.page,
              pageSize: typeof data.pageSize === "number" ? data.pageSize : 50,
              hasMore: data?.hasMore === true,
              ...(typeof data.total === "number" ? { total: data.total } : {}),
            }
          : null
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [projectIdFilter, statusFilter, priorityFilter, q, taskPage]);

  // Filter changes always jump back to page 1 — the pager never hides on a
  // page that no longer matches the active filters.
  React.useEffect(() => {
    setTaskPage(1);
  }, [projectIdFilter, statusFilter, priorityFilter, q]);

  React.useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  React.useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const projectMap = React.useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const openCreate = () => {
    setEditingTask(null);
    setFormOpen(true);
  };

  const changeStatus = async (task: Task, status: string) => {
    if (status === "DONE") {
      setCompleteTask(task);
      return;
    }
    // Wave #80 — the pause ledger: moving a task INTO BLOCKED never happens
    // silently. The dialog gathers the mandatory structured reason (backend
    // re-validates — enforcement lives in the API, not in a hidden button).
    if (status === "BLOCKED" && task.status !== "BLOCKED") {
      setPauseTask(task);
      return;
    }
    try {
      await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      toast.success("وضعیت به‌روزرسانی شد");
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const pauseSubmit = async (input: {
    category: PauseCategory;
    reason: string;
    nextAction: string;
  }) => {
    if (!pauseTask) return;
    setPauseBusy(true);
    try {
      await api(`/api/tasks/${pauseTask.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: "BLOCKED",
          pauseCategory: input.category,
          pauseReason: input.reason,
          pauseNextAction: input.nextAction,
        }),
      });
      toast.success("وظیفه متوقف شد — دلیل و راه ادامه در دفتر توقف‌ها ثبت است");
      setPauseTask(null);
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setPauseBusy(false);
    }
  };

  const addChecklistItem = async (task: Task) => {
    if (!checklistText.trim()) return;
    try {
      await api(`/api/tasks/${task.id}/checklist`, {
        method: "POST",
        body: JSON.stringify({ text: checklistText.trim() }),
      });
      setChecklistText("");
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const toggleChecklistItem = async (task: Task, item: ChecklistItem, done: boolean) => {
    try {
      await api(`/api/tasks/${task.id}/checklist/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ done }),
      });
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const deleteChecklistItem = async (task: Task, item: ChecklistItem) => {
    try {
      await api(`/api/tasks/${task.id}/checklist/${item.id}`, { method: "DELETE" });
      await loadTasks();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await api(`/api/tasks/${deleteTarget.id}`, { method: "DELETE" });
    toast.success("وظیفه حذف شد");
    setDeleteTarget(null);
    await loadTasks();
  };

  const isTaskOverdue = (task: Task) =>
    isPastDate(task.dueDate) && !["DONE", "CANCELLED"].includes(task.status);

  /** Opens the AI task-suggestion dialog, defaulting to the active filter. */
  const openSuggestDialog = () => {
    const fallback = projectIdFilter !== "ALL" ? projectIdFilter : (projects[0]?.id ?? "");
    if (!fallback) {
      toast.error("اول یک پروژه بسازید تا هوش مصنوعی برایش وظیفه پیشنهاد دهد.");
      return;
    }
    setSuggestProjectId(fallback);
    setSuggestions([]);
    setSuggestNote("");
    setAddedTitles(new Set());
    setSuggestOpen(true);
  };

  const fetchSuggestions = async () => {
    if (!suggestProjectId || suggesting) return;
    setSuggesting(true);
    try {
      const res = await api<{
        suggestions: TaskSuggestions["tasks"];
        note: string;
        source: string;
      }>("/api/tasks/suggest", {
        method: "POST",
        body: JSON.stringify({ projectId: suggestProjectId }),
      });
      setSuggestions(res.suggestions ?? []);
      setSuggestNote(res.note ?? "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSuggesting(false);
    }
  };

  const addSuggested = async (item: TaskSuggestions["tasks"][number]) => {
    if (addedTitles.has(item.title) || addingTitle) return;
    setAddingTitle(item.title);
    try {
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          projectId: suggestProjectId,
          title: item.title,
          estimatedMinutes: item.estimatedMinutes,
          priority: item.priority,
        }),
      });
      setAddedTitles((prev) => new Set(prev).add(item.title));
      toast.success("وظیفه اضافه شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setAddingTitle(null);
    }
  };

  const renderChecklist = (task: Task) => (
    <div className="space-y-2 rounded-lg bg-muted/40 p-3">
      <p className="text-xs font-medium text-muted-foreground">چک‌لیست</p>
      {task.checklist.length === 0 ? (
        <p className="text-xs text-muted-foreground">موردی در چک‌لیست نیست.</p>
      ) : (
        <ul className="space-y-1.5">
          {task.checklist.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <Checkbox
                id={`chk-${item.id}`}
                checked={item.done}
                onCheckedChange={(v) => void toggleChecklistItem(task, item, v === true)}
                aria-label={`چک‌لیست: ${item.text}`}
              />
              <label
                htmlFor={`chk-${item.id}`}
                className={`flex-1 cursor-pointer text-sm ${item.done ? "text-muted-foreground line-through" : ""}`}
              >
                {item.text}
              </label>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                onClick={() => void deleteChecklistItem(task, item)}
                aria-label="حذف مورد چک‌لیست"
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2 pt-1">
        <Input
          value={checklistText}
          onChange={(e) => setChecklistText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void addChecklistItem(task);
            }
          }}
          placeholder="مورد جدید چک‌لیست..."
          className="h-9"
          aria-label="مورد جدید چک‌لیست"
        />
        <Button
          variant="outline"
          size="sm"
          className="h-9 shrink-0"
          onClick={() => void addChecklistItem(task)}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          افزودن
        </Button>
      </div>
    </div>
  );

  const renderTaskMeta = (task: Task) => {
    const projectName = projectMap.get(task.projectId)?.title;
    const milestoneTitle = task.milestoneTitle ?? task.milestone?.title ?? null;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {projectName ? <span>پروژه: {projectName}</span> : null}
        {milestoneTitle ? <span>Milestone: {milestoneTitle}</span> : null}
        {task.dueDate ? (
          <span className={isTaskOverdue(task) ? "font-medium text-destructive" : ""}>
            موعد: {formatDateFa(task.dueDate, tz)}
          </span>
        ) : null}
        <span>
          تخمین: {formatMinutes(task.estimatedMinutes)} — واقعی: {formatMinutes(task.actualMinutes)}
        </span>
        {task.checklist.length > 0 ? (
          <span>
            چک‌لیست: {formatFa(task.checklist.filter((c) => c.done).length)}/{formatFa(task.checklist.length)}
          </span>
        ) : null}
      </div>
    );
  };

  const renderActions = (task: Task, compact = false) => (
    <div className={`flex flex-wrap items-center ${compact ? "gap-1" : "gap-2"}`}>
      <Button asChild variant="outline" size={compact ? "sm" : "default"} className={compact ? "h-8" : "h-11"}>
        <Link href={`/tasks?tab=focus&taskId=${task.id}`}>
          <Play className="size-3.5" aria-hidden="true" />
          شروع تمرکز
        </Link>
      </Button>
      {!["DONE", "CANCELLED", "BLOCKED"].includes(task.status) ? (
        <Button
          variant="outline"
          size={compact ? "sm" : "default"}
          className={compact ? "h-8" : "h-11"}
          onClick={() => setPauseTask(task)}
        >
          <PauseCircle className="size-3.5" aria-hidden="true" />
          توقف
        </Button>
      ) : null}
      {!["DONE", "CANCELLED"].includes(task.status) ? (
        <Button variant="secondary" size={compact ? "sm" : "default"} className={compact ? "h-8" : "h-11"} onClick={() => setCompleteTask(task)}>
          <Check className="size-3.5" aria-hidden="true" />
          تکمیل
        </Button>
      ) : null}
      <Button variant="ghost" size={compact ? "sm" : "default"} className={compact ? "h-8" : "h-11"} onClick={() => setTimeLogTask(task)}>
        <Timer className="size-3.5" aria-hidden="true" />
        ثبت زمان
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={compact ? "size-8" : ""}
        onClick={() => {
          setEditingTask(task);
          setFormOpen(true);
        }}
        aria-label={`ویرایش ${task.title}`}
      >
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={`${compact ? "size-8" : ""} text-destructive`}
        onClick={() => setDeleteTarget(task)}
        aria-label={`حذف ${task.title}`}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="وظایف"
        description="وظایف کوچکِ متصل به پروژه‌ها؛ هر وظیفه معیار پذیرش و زمان تخمینی دارد."
        voiceClip="tasks"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void loadTasks()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openSuggestDialog} variant="outline" className="h-11">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              پیشنهاد با هوش مصنوعی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              وظیفه جدید
            </Button>
          </div>
        }
      />

      {taskPager === null && hasMoreTasks && (
        <p className="rounded-lg border border-accent/50 bg-accent/10 px-4 py-2 text-sm">
          بیش از ۳۰۰ وظیفه دارید؛ برای سبک‌ماندن پاسخ فقط موارد اخیر نمایش داده می‌شود و موارد قدیمی‌تر از خروجی پشتیبان (تنظیمات ← پشتیبان‌گیری) در دسترس‌اند.
        </p>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجوی وظایف..."
              className="pr-9"
              aria-label="جستجوی وظایف"
            />
          </div>
          <Select value={projectIdFilter} onValueChange={setProjectIdFilter}>
            <SelectTrigger className="w-full sm:w-44" aria-label="فیلتر پروژه">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه پروژه‌ها</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-40" aria-label="فیلتر وضعیت">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
              {TASK_STATUS_ORDER.map((s) => (
                <SelectItem key={s} value={s}>
                  {TASK_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-full sm:w-36" aria-label="فیلتر اولویت">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه اولویت‌ها</SelectItem>
              {Object.keys(PRIORITY_LABELS).map((p) => (
                <SelectItem key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Tabs value={view} onValueChange={(v) => setView(v as "list" | "kanban")}>
          <TabsList>
            <TabsTrigger value="list">فهرست</TabsTrigger>
            <TabsTrigger value="kanban">کانبان</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="وظیفه‌ای یافت نشد"
          hint="وظیفه‌ای متناسب با فیلترهای فعلی وجود ندارد یا هنوز وظیفه‌ای نساخته‌اید."
          action={
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ساخت وظیفه
            </Button>
          }
        />
      ) : view === "list" ? (
        <ul className="space-y-3">
          {tasks.map((task) => {
            const expanded = expandedId === task.id;
            return (
              <li key={task.id}>
                <Card className="py-0">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <PriorityBadge priority={task.priority} />
                          <StatusBadge status={task.status} />
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : task.id)}
                            className="truncate text-sm font-semibold underline-offset-4 hover:underline"
                            aria-expanded={expanded}
                          >
                            {task.title}
                          </button>
                          {expanded ? (
                            <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                          )}
                        </div>
                        {renderTaskMeta(task)}
                      </div>
                      <ChevronLeft
                        className="mt-1 hidden size-4 shrink-0 text-muted-foreground sm:block"
                        aria-hidden="true"
                      />
                    </div>
                    {expanded ? (
                      <div className="mt-3 space-y-3">
                        {task.description ? (
                          <p className="text-sm text-muted-foreground">{task.description}</p>
                        ) : null}
                        {task.acceptanceCriteria ? (
                          <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                            معیار پذیرش: {task.acceptanceCriteria}
                          </p>
                        ) : null}
                        {renderChecklist(task)}
                        {renderActions(task)}
                      </div>
                    ) : (
                      <div className="mt-3">{renderActions(task, true)}</div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {TASK_STATUS_ORDER.map((status) => {
            const columnTasks = tasks.filter((t) => t.status === status);
            return (
              <section
                key={status}
                aria-label={TASK_STATUS_LABELS[status]}
                className="w-60 shrink-0 rounded-xl bg-muted/50 p-2"
              >
                <div className="flex items-center justify-between px-1 py-1.5">
                  <h2 className="text-sm font-semibold">{TASK_STATUS_LABELS[status]}</h2>
                  <span className="text-xs text-muted-foreground">{formatFa(columnTasks.length)}</span>
                </div>
                <div className="space-y-2">
                  {columnTasks.length === 0 ? (
                    <p className="px-1 py-4 text-center text-xs text-muted-foreground">خالی</p>
                  ) : (
                    columnTasks.map((task) => (
                      <Card key={task.id} className="py-0">
                        <CardContent className="space-y-2 p-2.5">
                          <div className="flex items-center gap-1.5">
                            <PriorityBadge priority={task.priority} />
                            {isTaskOverdue(task) ? (
                              <span className="text-xs font-medium text-destructive">عقب‌افتاده</span>
                            ) : null}
                          </div>
                          <p className="line-clamp-2 text-sm font-medium">{task.title}</p>
                          {renderTaskMeta(task)}
                          <Select
                            value={task.status}
                            onValueChange={(v) => void changeStatus(task, v)}
                          >
                            <SelectTrigger className="h-8 w-full text-xs" aria-label={`تغییر وضعیت ${task.title}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {TASK_STATUS_ORDER.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s === "DONE" ? `${TASK_STATUS_LABELS[s]} (با ثبت نتیجه)` : TASK_STATUS_LABELS[s]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div className="flex items-center justify-between">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              onClick={() => {
                                setEditingTask(task);
                                setFormOpen(true);
                              }}
                              aria-label={`ویرایش ${task.title}`}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                              <Link href={`/tasks?tab=focus&taskId=${task.id}`}>
                                <Play className="size-3" aria-hidden="true" />
                                تمرکز
                              </Link>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {!loading && taskPager !== null && tasks.length > 0 && (
        <Pager info={taskPager} onPage={(p) => setTaskPage(p)} disabled={loading} />
      )}

      <TaskFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        task={editingTask}
        projects={projects}
        tasks={tasks}
        defaultProjectId={projectIdFilter !== "ALL" ? projectIdFilter : ""}
        onSaved={loadTasks}
      />

      <CompleteTaskDialog
        open={completeTask !== null}
        onOpenChange={(open) => !open && setCompleteTask(null)}
        task={completeTask}
        onCompleted={loadTasks}
      />

      <TimeLogDialog
        open={timeLogTask !== null}
        onOpenChange={(open) => !open && setTimeLogTask(null)}
        task={timeLogTask}
        onSaved={loadTasks}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف وظیفه"
        description={`وظیفه «${deleteTarget?.title ?? ""}» و چک‌لیست آن حذف می‌شود.`}
        confirmLabel="حذف"
        destructive
        onConfirm={confirmDelete}
      />

      <PauseDialog
        open={pauseTask !== null}
        onOpenChange={(open) => !open && setPauseTask(null)}
        title={`توقف وظیفه: ${pauseTask?.title ?? ""}`}
        description="وظیفه به «مسدود» می‌رود؛ دلیل، دسته‌بندی و اقدام بعدی در دفتر توقف‌ها ثبت می‌شود تا مسیر بازگشت روشن بماند."
        confirmLabel="ثبت توقف در دفتر"
        busy={pauseBusy}
        onSubmit={(input) => void pauseSubmit(input)}
      />

      {/* AI task suggestions */}
      <Dialog open={suggestOpen} onOpenChange={(open) => {
        setSuggestOpen(open);
        if (!open && addedTitles.size > 0) void loadTasks();
      }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              پیشنهاد وظایف با هوش مصنوعی
              <VoiceGuide clip="tasks-form" compact />
            </DialogTitle>
            <DialogDescription>
              پروژه را انتخاب کنید؛ چند وظیفه‌ی کوچکِ قابل‌انجام پیشنهاد می‌شود و هر کدام را خواستید اضافه کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="suggest-project">پروژه</Label>
              <Select
                value={suggestProjectId}
                onValueChange={(v) => {
                  setSuggestProjectId(v);
                  setSuggestions([]);
                  setSuggestNote("");
                }}
              >
                <SelectTrigger id="suggest-project" className="w-full" aria-label="انتخاب پروژه">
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

            {suggestions.length === 0 ? (
              <Button
                onClick={() => void fetchSuggestions()}
                disabled={suggesting || !suggestProjectId}
                className="h-11 w-full"
              >
                {suggesting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-4 text-primary" aria-hidden="true" />
                )}
                {suggesting ? "هوش مصنوعی در حال فکر کردن است…" : "دریافت پیشنهادها"}
              </Button>
            ) : (
              <div className="space-y-2">
                {suggestNote ? (
                  <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-6">{suggestNote}</p>
                ) : null}
                {suggestions.map((item) => {
                  const added = addedTitles.has(item.title);
                  return (
                    <div
                      key={item.title}
                      className="flex items-center justify-between gap-2 rounded-lg border p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          {PRIORITY_LABELS[item.priority as keyof typeof PRIORITY_LABELS] ?? item.priority}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {formatMinutes(item.estimatedMinutes)}
                        </Badge>
                        <Button
                          size="sm"
                          variant={added ? "ghost" : "default"}
                          className="h-8"
                          disabled={added || addingTitle !== null}
                          onClick={() => void addSuggested(item)}
                        >
                          {added ? (
                            <>
                              <Check className="size-3.5" aria-hidden="true" />
                              اضافه شد
                            </>
                          ) : addingTitle === item.title ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            "افزودن"
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
                <Button
                  variant="outline"
                  className="h-10 w-full"
                  onClick={() => void fetchSuggestions()}
                  disabled={suggesting}
                >
                  {suggesting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
                  پیشنهادهای جدید
                </Button>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuggestOpen(false)}>
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TasksPage() {
  return (
    <React.Suspense
      fallback={
        <div className="space-y-4">
          <PageHeader title="وظایف" voiceClip="tasks" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <TasksPageInner />
    </React.Suspense>
  );
}
