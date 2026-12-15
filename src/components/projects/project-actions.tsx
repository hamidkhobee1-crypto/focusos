"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Eye, Loader2, PauseCircle, PlayCircle, Archive, Trash2, Rocket } from "lucide-react";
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SmartFillButton } from "@/components/shared/smart-fill-button";
import { ApiClientError, api } from "@/components/shared/api-client";
import { VoiceGuide } from "@/components/shared/voice-guide";
import type { Project } from "@/components/shared/api-types";

function extractActiveTitle(details: unknown): string {
  if (details && typeof details === "object" && "activeProject" in details) {
    const ap: unknown = (details as Record<string, unknown>).activeProject;
    if (typeof ap === "string") return ap;
    if (ap && typeof ap === "object" && "title" in ap) {
      return String((ap as Record<string, unknown>).title);
    }
  }
  return "";
}

const NO_ACTIVATE_STATUSES = ["ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED"];
const PAUSABLE_STATUSES = ["ACTIVE", "BLOCKED"];
// Wave #65 — «پایان ساخت و ورود به فاز پس از انتشار»: offered while the build
// is still the working phase; once COMPLETED the post-launch tab takes over.
const COMPLETABLE_STATUSES = ["PLANNED", "ACTIVE", "BLOCKED", "PAUSED"];

interface ProjectActionButtonsProps {
  project: Project;
  onChanged: () => void | Promise<void>;
  compact?: boolean;
}

/**
 * Lifecycle actions (activate / pause with reason / archive) shared between the
 * projects list and the project detail header. Renders its own dialogs.
 */
export function ProjectActionButtons({ project, onChanged, compact = false }: ProjectActionButtonsProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [pauseOpen, setPauseOpen] = React.useState(false);
  const [pauseReason, setPauseReason] = React.useState("");
  const [pauseBusy, setPauseBusy] = React.useState(false);
  const [switchTitle, setSwitchTitle] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [completeOpen, setCompleteOpen] = React.useState(false);
  const [completeReason, setCompleteReason] = React.useState("");
  const [completeBusy, setCompleteBusy] = React.useState(false);

  const activate = async (confirmSwitch: boolean) => {
    setBusy(true);
    try {
      await api(`/api/projects/${project.id}/activate`, {
        method: "POST",
        body: JSON.stringify({ confirmSwitch }),
      });
      if (!confirmSwitch) toast.success("پروژه فعال شد");
      await onChanged();
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "PRIMARY_ACTIVE_EXISTS") {
        setSwitchTitle(extractActiveTitle(error.details));
      } else {
        toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmSwitchActivate = async () => {
    setSwitchTitle(null);
    try {
      await api(`/api/projects/${project.id}/activate`, {
        method: "POST",
        body: JSON.stringify({ confirmSwitch: true }),
      });
      toast.success("پروژه‌ی اصلی با موفقیت جایگزین شد");
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    }
  };

  const pause = async () => {
    if (!pauseReason.trim()) {
      toast.error("دلیل توقف الزامی است.");
      return;
    }
    setPauseBusy(true);
    try {
      await api(`/api/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "PAUSED", pauseReason: pauseReason.trim() }),
      });
      toast.success("پروژه متوقف شد");
      setPauseOpen(false);
      setPauseReason("");
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setPauseBusy(false);
    }
  };

  // Soft archive keeps everything; the HARD delete (DELETE /api/projects/[id])
  // is the separate destructive flow below (decision #25).
  const archive = async () => {
    await api(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "ARCHIVED" }),
    });
    toast.success("پروژه آرشیو شد");
    await onChanged();
  };

  // Wave #65 — «پایان ساخت و ورود به فاز پس از انتشار». The reason is
  // mandatory (nothing stays unanswered) and is journaled server-side as a
  // Decision(kind EXIT); COMPLETED releases the single primary slot.
  const complete = async () => {
    if (completeReason.trim().length < 5) {
      toast.error("ثبت دلیل پایان ساخت الزامی است.");
      return;
    }
    setCompleteBusy(true);
    try {
      await api(`/api/projects/${project.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ reason: completeReason.trim() }),
      });
      toast.success("پروژه وارد فاز پس از انتشار شد — بخش «بعد از ساخت» آماده است");
      setCompleteOpen(false);
      setCompleteReason("");
      await onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطای شبکه — دوباره تلاش کنید");
    } finally {
      setCompleteBusy(false);
    }
  };

  const deleteProject = async () => {
    await api(`/api/projects/${project.id}`, { method: "DELETE" });
    toast.success("پروژه برای همیشه حذف شد");
    setDeleteOpen(false);
    await onChanged();
    // On the detail page the project no longer exists after this point.
    if (pathname.startsWith(`/projects/${project.id}`)) router.push("/projects");
  };

  const sizeClass = compact ? "h-8 text-xs" : "h-11";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className={sizeClass}>
          <Link href={`/projects/${project.id}`}>
            <Eye className="size-4" aria-hidden="true" />
            مشاهده
          </Link>
        </Button>
        {!NO_ACTIVATE_STATUSES.includes(project.status) ? (
          <Button onClick={() => void activate(false)} disabled={busy} className={sizeClass}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <PlayCircle className="size-4" aria-hidden="true" />}
            فعال‌سازی
          </Button>
        ) : null}
        {PAUSABLE_STATUSES.includes(project.status) ? (
          <Button
            variant="outline"
            onClick={() => setPauseOpen(true)}
            className={sizeClass}
          >
            <PauseCircle className="size-4" aria-hidden="true" />
            توقف
          </Button>
        ) : null}
        {project.role === "MAIN" && COMPLETABLE_STATUSES.includes(project.status) ? (
          <Button onClick={() => setCompleteOpen(true)} variant="outline" className={sizeClass}>
            <Rocket className="size-4" aria-hidden="true" />
            پایان ساخت
          </Button>
        ) : null}
        {project.status !== "ARCHIVED" ? (
          <Button
            variant="ghost"
            onClick={() => setArchiveOpen(true)}
            className={`${sizeClass} text-muted-foreground`}
          >
            <Archive className="size-4" aria-hidden="true" />
            آرشیو
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onClick={() => setDeleteOpen(true)}
          className={`${sizeClass} text-destructive hover:text-destructive`}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          حذف
        </Button>
      </div>

      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              توقف پروژه
              <VoiceGuide clip="projects" compact />
            </DialogTitle>
            <DialogDescription>
              ثبت دلیل توقف الزامی است؛ این دلیل در کارت پروژه نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`pause-reason-${project.id}`}>دلیل توقف</Label>
            {/* Wave 72 — «دریافت هوشمند» drafts the mandatory reason from the
                project's real state; the user reviews and edits before any
                save (nothing is auto-submitted). */}
            <SmartFillButton
              kind="pause-reason"
              projectId={project.id}
              formHint={pauseReason}
              onApply={(fields) => {
                if (typeof fields.reason === "string" && fields.reason.trim()) {
                  setPauseReason(fields.reason);
                }
              }}
              className="w-full"
            />
            <Textarea
              id={`pause-reason-${project.id}`}
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              rows={3}
              placeholder="چرا این پروژه را متوقف می‌کنید؟"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPauseOpen(false)} disabled={pauseBusy}>
              انصراف
            </Button>
            <Button variant="destructive" onClick={() => void pause()} disabled={pauseBusy} className="h-11">
              {pauseBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              توقف پروژه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={switchTitle !== null}
        onOpenChange={(open) => !open && setSwitchTitle(null)}
        title="تعویض پروژه اصلی"
        description={`پروژه‌ی اصلی فعال${switchTitle ? ` (${switchTitle})` : ""} متوقف و این پروژه فعال می‌شود. ادامه می‌دهید؟`}
        confirmLabel="توقف و فعال‌سازی"
        onConfirm={confirmSwitchActivate}
      />

      {/* Wave #65 — complete-the-build dialog with the mandatory reason. */}
      <Dialog open={completeOpen} onOpenChange={setCompleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              پایان ساخت پروژه
              <VoiceGuide clip="projects" compact />
            </DialogTitle>
            <DialogDescription>
              پروژه «{project.title}» وارد فاز پس از انتشار می‌شود: درآمد و فروش، معرفی و تبلیغات، نقد و جلسه‌ی دفاع و تصمیم ادامه/توقف در بخش «بعد از ساخت» پیگیری می‌شود. دلیل پایان ساخت در دفتر تصمیم‌ها با نوع EXIT ثبت می‌شود و جای پروژه‌ی اصلی آزاد می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`complete-reason-${project.id}`}>دلیل پایان ساخت</Label>
            {/* Wave 72 — the same «دریافت هوشمند» control: a grounded, editable
                draft of the EXIT reason. */}
            <SmartFillButton
              kind="complete-reason"
              projectId={project.id}
              formHint={completeReason}
              onApply={(fields) => {
                if (typeof fields.reason === "string" && fields.reason.trim()) {
                  setCompleteReason(fields.reason);
                }
              }}
              className="w-full"
            />
            <Textarea
              id={`complete-reason-${project.id}`}
              value={completeReason}
              onChange={(e) => setCompleteReason(e.target.value)}
              rows={3}
              placeholder="چرا اکنون فاز ساخت را کامل‌شده اعلام می‌کنید؟ (حداقل ۵ نویسه)"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleteOpen(false)} disabled={completeBusy}>
              انصراف
            </Button>
            <Button onClick={() => void complete()} disabled={completeBusy} className="h-11">
              {completeBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Rocket className="size-4" aria-hidden="true" />}
              ورود به فاز پس از انتشار
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="آرشیو پروژه"
        description={`پروژه «${project.title}» آرشیو می‌شود و از فهرست فعال خارج می‌گردد.`}
        confirmLabel="آرشیو"
        destructive
        onConfirm={archive}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف کامل پروژه"
        description={
          <div className="space-y-2 leading-6">
            <p>
              پروژه «{project.title}» به‌طور دائمی حذف می‌شود. این کار برگشت‌پذیر نیست:
            </p>
            <ul className="list-inside list-disc space-y-1">
              <li>اهداف، فازها، Milestoneها، تحویل‌دادنی‌ها، وظایف، شواهد و ریسک‌های این پروژه حذف می‌شوند.</li>
              <li>تراکنش‌های مالی، تصمیم‌ها و آزمایش‌های متصل فقط جدا می‌شوند و تاریخچه‌شان باقی می‌ماند.</li>
            </ul>
            <p>اگر فقط می‌خواهید پروژه از فهرست فعال خارج شود، از «آرشیو» استفاده کنید.</p>
          </div>
        }
        confirmLabel="حذف دائمی"
        destructive
        onConfirm={deleteProject}
      />
    </>
  );
}
