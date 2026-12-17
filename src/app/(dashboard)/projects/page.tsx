"use client";

import * as React from "react";
import Link from "next/link";
import { FolderKanban, Loader2, Plus, RefreshCw } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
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
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { VoiceGuide } from "@/components/shared/voice-guide";
import { StatusBadge } from "@/components/shared/status-badge";
import { api } from "@/components/shared/api-client";
import { ProjectActionButtons } from "@/components/projects/project-actions";
import { isoToLocalInput, localInputToIso } from "@/components/shared/format";
import type { Idea, Project, ProjectsListResponse } from "@/components/shared/api-types";

interface CreateProjectState {
  title: string;
  description: string;
  role: "MAIN" | "RESEARCH";
  ideaId: string;
  continueCondition: string;
  reviseCondition: string;
  stopCondition: string;
  costCap: string;
  targetMetric: string;
  reviewDeadline: string;
}

const EMPTY_CREATE: CreateProjectState = {
  title: "",
  description: "",
  role: "MAIN",
  ideaId: "",
  continueCondition: "",
  reviseCondition: "",
  stopCondition: "",
  costCap: "",
  targetMetric: "",
  reviewDeadline: "",
};

export default function ProjectsPage() {
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [gatekeeper, setGatekeeper] = React.useState<ProjectsListResponse["gatekeeper"] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState<CreateProjectState>(EMPTY_CREATE);
  const [backlogIdeas, setBacklogIdeas] = React.useState<Idea[]>([]);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<ProjectsListResponse>("/api/projects");
      setProjects(Array.isArray(data.projects) ? data.projects : []);
      setGatekeeper(data.gatekeeper ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const openCreate = async () => {
    setForm(EMPTY_CREATE);
    setCreateOpen(true);
    try {
      const res = await api<{ ideas: Idea[] }>("/api/ideas?status=BACKLOG");
      setBacklogIdeas(Array.isArray(res?.ideas) ? res.ideas : []);
    } catch {
      setBacklogIdeas([]);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("عنوان پروژه الزامی است.");
      return;
    }
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      description: form.description,
      role: form.role,
      continueCondition: form.continueCondition,
      reviseCondition: form.reviseCondition,
      stopCondition: form.stopCondition,
      costCap: form.costCap,
      targetMetric: form.targetMetric,
    };
    if (form.ideaId) payload.ideaId = form.ideaId;
    const deadline = localInputToIso(form.reviewDeadline);
    if (deadline) payload.reviewDeadline = deadline;
    setSaving(true);
    try {
      await api<{ project: Project }>("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      toast.success("پروژه ساخته شد");
      setCreateOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const setField = <K extends keyof CreateProjectState>(key: K, value: CreateProjectState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="پروژه‌ها"
        description="پروژه‌های اصلی و تحقیقاتی با استراتژی خروج مشخص."
        voiceClip="projects"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={() => void openCreate()} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              پروژه جدید
            </Button>
          </div>
        }
      />

      <Card className="border-primary/40 py-0">
        <CardContent className="flex flex-col gap-1 p-4">
          <p className="text-sm font-medium">قانون دروازه‌بان: فقط یک پروژه‌ی اصلی فعال و حداکثر یک پروژه‌ی تحقیقاتی مجاز است.</p>
          {gatekeeper ? (
            <p className="text-xs text-muted-foreground">
              وضعیت فعلی — پروژه اصلی فعال: {gatekeeper.primary ? `«${gatekeeper.primary.title}»` : "ندارد"}؛ پروژه تحقیقاتی فعال: {gatekeeper.research ? `«${gatekeeper.research.title}»` : "ندارد"}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="هنوز پروژه‌ای ندارید"
          hint="پروژه را از یک ایده‌ی امتیازگرفته بسازید یا مستقیم ایجاد کنید."
          action={
            <Button onClick={() => void openCreate()} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ساخت پروژه
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const total = project._count?.tasks ?? 0;
            const done = project.tasksDone ?? 0;
            const percent = total > 0 ? Math.round((done / total) * 100) : 0;
            return (
              <Card key={project.id} className="flex h-full flex-col">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link
                      href={`/projects/${project.id}`}
                      className="font-semibold underline-offset-4 hover:underline"
                    >
                      {project.title}
                    </Link>
                    <StatusBadge status={project.status} />
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant={project.role === "MAIN" ? "default" : "secondary"}>
                      {project.role === "MAIN" ? "اصلی" : "تحقیقاتی"}
                    </Badge>
                    {total > 0 ? (
                      <Badge variant="outline" className="text-muted-foreground">
                        {done} از {total} وظیفه
                      </Badge>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-3">
                  {project.description ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
                  ) : null}
                  <div className="space-y-1">
                    <Progress value={percent} aria-label={`پیشرفت ${project.title}`} />
                    <p className="text-xs text-muted-foreground">پیشرفت: {percent}٪</p>
                  </div>
                  {project.status === "PAUSED" && project.pauseReason ? (
                    <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                      دلیل توقف: {project.pauseReason}
                    </p>
                  ) : null}
                </CardContent>
                <CardFooter className="pb-4">
                  <ProjectActionButtons project={project} onChanged={load} compact />
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              پروژه جدید
              <VoiceGuide clip="projects-form" compact />
            </DialogTitle>
            <DialogDescription>
              استراتژی خروج را از روز اول مشخص کنید: شرط ادامه، شرط بازنگری و شرط توقف.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="project-title">عنوان</Label>
                {/* Wave #84 — «دکمه دریافت هوشمند را در تمام قسمت ها باید
                    اعمال کنید»: the create-project form joins the smart-fill
                    family; the draft grounds itself in the REAL selected
                    idea, and the role/idea/exit-strategy stay the user's
                    own deliberate choices. */}
                <SmartFillButton
                  kind="project"
                  ideaId={form.ideaId || undefined}
                  formHint={form.title}
                  onApply={(fields) =>
                    setForm((prev) => ({
                      ...prev,
                      title:
                        typeof fields.title === "string" && fields.title
                          ? fields.title
                          : prev.title,
                      description:
                        typeof fields.description === "string" && fields.description
                          ? fields.description
                          : prev.description,
                    }))
                  }
                />
              </div>
              <Input
                id="project-title"
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-description">توضیح</Label>
              <Textarea
                id="project-description"
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="project-role">نقش پروژه</Label>
                <Select
                  value={form.role}
                  onValueChange={(v) => setField("role", v as CreateProjectState["role"])}
                >
                  <SelectTrigger id="project-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MAIN">پروژه اصلی</SelectItem>
                    <SelectItem value="RESEARCH">پروژه تحقیقاتی</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-idea">ایده مرتبط (اختیاری)</Label>
                <Select
                  value={form.ideaId || "NONE"}
                  onValueChange={(v) => setField("ideaId", v === "NONE" ? "" : v)}
                >
                  <SelectTrigger id="project-idea" className="w-full">
                    <SelectValue placeholder="بدون ایده" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون ایده</SelectItem>
                    {backlogIdeas.map((idea) => (
                      <SelectItem key={idea.id} value={idea.id}>
                        {idea.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">استراتژی خروج</p>
                {/* Decision #40 — smart draft for the three exit conditions. */}
                <SmartFillButton
                  kind="exit-strategy"
                  formHint={form.title}
                  onApply={(fields) =>
                    setForm((prev) => ({
                      ...prev,
                      continueCondition:
                        typeof fields.continueCondition === "string" && fields.continueCondition
                          ? fields.continueCondition
                          : prev.continueCondition,
                      reviseCondition:
                        typeof fields.reviseCondition === "string" && fields.reviseCondition
                          ? fields.reviseCondition
                          : prev.reviseCondition,
                      stopCondition:
                        typeof fields.stopCondition === "string" && fields.stopCondition
                          ? fields.stopCondition
                          : prev.stopCondition,
                      targetMetric:
                        typeof fields.targetMetric === "string" && fields.targetMetric
                          ? fields.targetMetric
                          : prev.targetMetric,
                    }))
                  }
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="project-continue">شرط ادامه</Label>
                  <Textarea
                    id="project-continue"
                    value={form.continueCondition}
                    onChange={(e) => setField("continueCondition", e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-revise">شرط بازنگری</Label>
                  <Textarea
                    id="project-revise"
                    value={form.reviseCondition}
                    onChange={(e) => setField("reviseCondition", e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-stop">شرط توقف</Label>
                  <Textarea
                    id="project-stop"
                    value={form.stopCondition}
                    onChange={(e) => setField("stopCondition", e.target.value)}
                    rows={2}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-costcap">سقف هزینه</Label>
                  <Input
                    id="project-costcap"
                    value={form.costCap}
                    onChange={(e) => setField("costCap", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-targetmetric">معیار هدف</Label>
                  <Input
                    id="project-targetmetric"
                    value={form.targetMetric}
                    onChange={(e) => setField("targetMetric", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="project-reviewdeadline">مهلت بازنگری</Label>
                  {/* Decision #64 — the user enters dates in the Jalali calendar. */}
                  <JalaliDateInput
                    id="project-reviewdeadline"
                    mode="local"
                    ariaLabel="مهلت بازنگری"
                    value={form.reviewDeadline}
                    onChange={(v) => setField("reviewDeadline", v)}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>
                انصراف
              </Button>
              <Button type="submit" disabled={saving} className="h-11">
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ساخت پروژه
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
