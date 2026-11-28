"use client";

import * as React from "react";
import {
  Archive,
  ArchiveRestore,
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ApiClientError, api } from "@/components/shared/api-client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatFa } from "@/components/shared/format";
import type { Idea, ResearchLink, SimilarIdea } from "@/components/shared/api-types";

function parseTags(idea: Pick<Idea, "tags">): string[] {
  if (Array.isArray(idea.tags)) return idea.tags;
  try {
    const parsed: unknown = JSON.parse(idea.tags);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function parseLinks(idea: Pick<Idea, "researchLinks">): ResearchLink[] {
  if (Array.isArray(idea.researchLinks)) return idea.researchLinks;
  try {
    const parsed: unknown = JSON.parse(idea.researchLinks);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (l): l is ResearchLink =>
        !!l &&
        typeof l === "object" &&
        typeof (l as Record<string, unknown>).title === "string" &&
        typeof (l as Record<string, unknown>).url === "string"
    );
  } catch {
    return [];
  }
}

interface IdeaFormState {
  title: string;
  description: string;
  problem: string;
  targetCustomer: string;
  revenueModel: string;
  capitalNotes: string;
  difficultyNotes: string;
  riskNotes: string;
  category: string;
  tagsInput: string;
  links: ResearchLink[];
}

const emptyForm: IdeaFormState = {
  title: "",
  description: "",
  problem: "",
  targetCustomer: "",
  revenueModel: "",
  capitalNotes: "",
  difficultyNotes: "",
  riskNotes: "",
  category: "",
  tagsInput: "",
  links: [],
};

function ideaToForm(idea: Idea): IdeaFormState {
  return {
    title: idea.title,
    description: idea.description,
    problem: idea.problem,
    targetCustomer: idea.targetCustomer,
    revenueModel: idea.revenueModel,
    capitalNotes: idea.capitalNotes,
    difficultyNotes: idea.difficultyNotes,
    riskNotes: idea.riskNotes,
    category: idea.category,
    tagsInput: parseTags(idea).join("، "),
    links: parseLinks(idea),
  };
}

export default function IdeasPage() {
  const [ideas, setIdeas] = React.useState<Idea[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searchInput, setSearchInput] = React.useState("");
  const q = useDebouncedValue(searchInput, 300);
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [categoryInput, setCategoryInput] = React.useState("");
  const [selectedTags, setSelectedTags] = React.useState<string[]>([]);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<IdeaFormState>(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Idea | null>(null);
  const [similarIdeas, setSimilarIdeas] = React.useState<SimilarIdea[]>([]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const data = await api<{ ideas: Idea[] }>(`/api/ideas${params.toString() ? `?${params.toString()}` : ""}`);
      setIdeas(Array.isArray(data?.ideas) ? data.ideas : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const allTags = React.useMemo(() => {
    const set = new Set<string>();
    for (const idea of ideas) for (const t of parseTags(idea)) set.add(t);
    return Array.from(set).sort();
  }, [ideas]);

  const visibleIdeas = React.useMemo(() => {
    const cat = categoryInput.trim().toLowerCase();
    return ideas.filter((idea) => {
      if (cat && !idea.category.toLowerCase().includes(cat)) return false;
      if (selectedTags.length > 0) {
        const tags = parseTags(idea);
        if (!selectedTags.every((t) => tags.includes(t))) return false;
      }
      return true;
    });
  }, [ideas, categoryInput, selectedTags]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = React.useCallback((idea: Idea) => {
    setEditingId(idea.id);
    setForm(ideaToForm(idea));
    setFormOpen(true);
  }, []);

  const viewSimilar = async (id: string) => {
    try {
      const res = await api<{ idea: Idea }>(`/api/ideas/${id}`);
      setSimilarIdeas([]);
      openEdit(res.idea);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("عنوان ایده الزامی است.");
      return;
    }
    const tags = form.tagsInput
      .split(/[،,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const payload = {
      title: form.title.trim(),
      description: form.description,
      problem: form.problem,
      targetCustomer: form.targetCustomer,
      revenueModel: form.revenueModel,
      capitalNotes: form.capitalNotes,
      difficultyNotes: form.difficultyNotes,
      riskNotes: form.riskNotes,
      category: form.category.trim(),
      tags,
      researchLinks: form.links.filter((l) => l.title.trim() || l.url.trim()),
    };
    setSaving(true);
    try {
      if (editingId) {
        await api(`/api/ideas/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("ایده ذخیره شد");
        setSimilarIdeas([]);
        setFormOpen(false);
      } else {
        const res = await api<{ idea: Idea; similarIdeas: SimilarIdea[] }>("/api/ideas", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("ایده ثبت شد");
        setFormOpen(false);
        setSimilarIdeas(res.similarIdeas ?? []);
      }
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (idea: Idea) => {
    try {
      const nextStatus = idea.status === "ARCHIVED" ? "BACKLOG" : "ARCHIVED";
      await api(`/api/ideas/${idea.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(nextStatus === "ARCHIVED" ? "ایده آرشیو شد" : "ایده از آرشیو خارج شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api(`/api/ideas/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("ایده حذف شد");
      setDeleteTarget(null);
      await load();
    } catch (error) {
      setDeleteTarget(null);
      if (error instanceof ApiClientError && error.code === "IDEAS_IN_USE") {
        toast.error("به پروژه متصل است");
      } else {
        toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      }
    }
  };

  const setField = (key: keyof IdeaFormState, value: string | ResearchLink[]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="صندوق ایده‌ها"
        description="ایده‌ها را قبل از هر هزینه‌ای ثبت، رده‌بندی و پالایش کنید."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading} className="h-11">
              <RefreshCw className="size-4" aria-hidden="true" />
              به‌روزرسانی
            </Button>
            <Button onClick={openCreate} className="h-11">
              <Plus className="size-4" aria-hidden="true" />
              ایده جدید
            </Button>
          </div>
        }
      />

      {similarIdeas.length > 0 ? (
        <Card className="border-accent/60">
          <CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <TriangleAlert className="size-4 text-accent-foreground" aria-hidden="true" />
              ایده‌های مشابه از قبل موجود است:
            </p>
            <ul className="space-y-2">
              {similarIdeas.map((s) => {
                const pct = s.similarity <= 1 ? Math.round(s.similarity * 100) : Math.round(s.similarity);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{s.title}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge variant="outline">شباهت: {formatFa(pct)}٪</Badge>
                      <Button variant="ghost" size="sm" className="h-8" onClick={() => void viewSimilar(s.id)}>
                        مشاهده
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجو در ایده‌ها..."
              className="pr-9"
              aria-label="جستجوی ایده"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44" aria-label="فیلتر وضعیت">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">همه</SelectItem>
              <SelectItem value="BACKLOG">در صندوق</SelectItem>
              <SelectItem value="ARCHIVED">آرشیو</SelectItem>
            </SelectContent>
          </Select>
          <Input
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value)}
            placeholder="فیلتر دسته‌بندی"
            className="w-full sm:w-44"
            aria-label="فیلتر دسته‌بندی"
          />
        </div>
        {allTags.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {allTags.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setSelectedTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-accent/10"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            {selectedTags.length > 0 ? (
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="rounded-full px-3 py-1 text-xs text-muted-foreground underline underline-offset-4"
              >
                پاک‌کردن فیلترها
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : visibleIdeas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title={ideas.length === 0 ? "هیچ ایده‌ای ثبت نشده است" : "نتیجه‌ای برای فیلترهای فعلی نیست"}
          hint={
            ideas.length === 0
              ? "هر ایده را با مسئله، مشتری هدف و مدل درآمد ثبت کنید تا بعدا قابل تحلیل باشد."
              : "فیلترهای جستجو یا دسته‌بندی را تغییر دهید."
          }
          action={
            ideas.length === 0 ? (
              <Button onClick={openCreate} className="h-11">
                <Plus className="size-4" aria-hidden="true" />
                ثبت اولین ایده
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {visibleIdeas.map((idea) => {
            const tags = parseTags(idea);
            return (
              <li key={idea.id}>
                <Card
                  className="cursor-pointer py-0 transition-shadow hover:shadow-md"
                  onClick={() => openEdit(idea)}
                >
                  <CardContent className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-semibold">{idea.title}</h2>
                          <StatusBadge status={idea.status} />
                          {idea.score ? (
                            <Badge variant="secondary">امتیاز: {formatFa(Math.round(idea.score.finalScore * 10) / 10)}</Badge>
                          ) : null}
                          {idea.category ? <Badge variant="outline">{idea.category}</Badge> : null}
                        </div>
                        {idea.description ? (
                          <p className="line-clamp-2 text-sm text-muted-foreground">{idea.description}</p>
                        ) : null}
                        {tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {tags.map((t) => (
                              <Badge key={t} variant="outline" className="text-muted-foreground">
                                {t}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div
                        className="flex shrink-0 gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(idea)}
                          aria-label={`ویرایش ${idea.title}`}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => void toggleArchive(idea)}
                          aria-label={idea.status === "ARCHIVED" ? "خروج از آرشیو" : "آرشیو کردن"}
                        >
                          {idea.status === "ARCHIVED" ? (
                            <ArchiveRestore className="size-4" aria-hidden="true" />
                          ) : (
                            <Archive className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          onClick={() => setDeleteTarget(idea)}
                          aria-label={`حذف ${idea.title}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "ویرایش ایده" : "ثبت ایده جدید"}</DialogTitle>
            <DialogDescription>
              فیلدها را هرچه دقیق‌تر پر کنید؛ تحلیل امتیاز بر همین اساس انجام می‌شود.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="idea-title">عنوان</Label>
              <Input
                id="idea-title"
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-description">توضیح</Label>
              <Textarea
                id="idea-description"
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="idea-category">دسته‌بندی</Label>
                <Input
                  id="idea-category"
                  value={form.category}
                  onChange={(e) => setField("category", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-tags">برچسب‌ها (با ویرگول جدا کنید)</Label>
                <Input
                  id="idea-tags"
                  value={form.tagsInput}
                  onChange={(e) => setField("tagsInput", e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-problem">مسئله</Label>
              <Textarea
                id="idea-problem"
                value={form.problem}
                onChange={(e) => setField("problem", e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-customer">مشتری هدف</Label>
              <Textarea
                id="idea-customer"
                value={form.targetCustomer}
                onChange={(e) => setField("targetCustomer", e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="idea-revenue">مدل درآمد</Label>
              <Textarea
                id="idea-revenue"
                value={form.revenueModel}
                onChange={(e) => setField("revenueModel", e.target.value)}
                rows={2}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="idea-capital">یادداشت سرمایه</Label>
                <Textarea
                  id="idea-capital"
                  value={form.capitalNotes}
                  onChange={(e) => setField("capitalNotes", e.target.value)}
                  rows={2}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-difficulty">یادداشت دشواری</Label>
                <Textarea
                  id="idea-difficulty"
                  value={form.difficultyNotes}
                  onChange={(e) => setField("difficultyNotes", e.target.value)}
                  rows={2}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="idea-risk">یادداشت ریسک</Label>
                <Textarea
                  id="idea-risk"
                  value={form.riskNotes}
                  onChange={(e) => setField("riskNotes", e.target.value)}
                  rows={2}
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <Label>لینک‌های تحقیق</Label>
              {form.links.map((link, idx) => (
                <div key={idx} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center">
                  <Input
                    value={link.title}
                    onChange={(e) =>
                      setField(
                        "links",
                        form.links.map((l, i) => (i === idx ? { ...l, title: e.target.value } : l))
                      )
                    }
                    placeholder="عنوان"
                    aria-label="عنوان لینک"
                    className="sm:flex-1"
                  />
                  <Input
                    value={link.url}
                    onChange={(e) =>
                      setField(
                        "links",
                        form.links.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l))
                      )
                    }
                    placeholder="آدرس"
                    dir="ltr"
                    aria-label="آدرس لینک"
                    className="sm:flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    onClick={() => setField("links", form.links.filter((_, i) => i !== idx))}
                    aria-label="حذف لینک"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                onClick={() => setField("links", [...form.links, { title: "", url: "" }])}
                className="h-11"
              >
                <Plus className="size-4" aria-hidden="true" />
                افزودن لینک
              </Button>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
                انصراف
              </Button>
              <Button type="submit" disabled={saving} className="h-11">
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                {editingId ? "ذخیره تغییرات" : "ثبت ایده"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="حذف ایده"
        description={`ایده «${deleteTarget?.title ?? ""}» برای همیشه حذف می‌شود.`}
        confirmLabel="حذف"
        destructive
        onConfirm={confirmDelete}
      />
    </div>
  );
}
