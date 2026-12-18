"use client";

/**
 * Notification bell (decision #39) — the in-app notification reader.
 *
 * Professional contract:
 * - Honest counts: the unread badge is the server's real count (never a
 *   guess); ۹۹+ renders above one hundred.
 * - Patient polling: 60s interval + refresh on focus/visibility — no socket
 *   theatrics for a single-user dashboard.
 * - Everything is a real action: clicking a row marks it read and navigates
 *   to its in-app link; «علامت‌گذاری همه» bulk-reads; per-row delete works.
 * - Voice contract: action feedback goes through the app toast wrapper
 *   (announced), not raw sonner.
 * - Wave 67 (owner request — mobile professionalism): on phones the panel is
 *   a full-width bottom SHEET (near-viewport-width, larger rows, 44px+ touch
 *   targets, safe-area padding) instead of a cramped 320px popover that
 *   clipped at the screen edge; desktop keeps the anchored popover. One
 *   <NotificationList> serves both presentations.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  Bell,
  CalendarClock,
  CheckCheck,
  Gauge,
  GitMerge,
  PauseCircle,
  Radar,
  Sparkles,
  SquareStack,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { api } from "@/components/shared/api-client";
import { toast } from "@/lib/toast";
import { useIsMobile } from "@/hooks/use-mobile";
import type { NotificationDto, NotificationsPageDto } from "@/components/shared/api-types";
import { cn } from "@/lib/utils";
import { useSettings } from "./settings-context";

const POLL_INTERVAL_MS = 60_000;

const TYPE_META: Record<
  NotificationDto["type"],
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  IDEA_MERGED: { label: "ادغام", icon: GitMerge, tone: "text-sky-500" },
  IDEA_SCORED: { label: "امتیاز", icon: Gauge, tone: "text-emerald-500" },
  OPPORTUNITY_SAVED: { label: "فرصت", icon: Radar, tone: "text-amber-500" },
  TASK_DUE_SOON: { label: "ددلاین", icon: CalendarClock, tone: "text-orange-500" },
  TASK_OVERDUE: { label: "عقب‌افتاده", icon: AlarmClock, tone: "text-red-500" },
  // Wave #80 — the «تعیین تکلیف» nudge for stale OPEN pauses.
  PAUSE_STALE: { label: "توقف فرسوده", icon: PauseCircle, tone: "text-destructive" },
  // Wave #83 — the «نوبت شماست» nudge for stale OPEN escalations. The
  // reminder asks; the engine NEVER decides on its own.
  ESCALATION_STALE: { label: "تصمیم معلق فرسوده", icon: SquareStack, tone: "text-amber-600" },
  SYSTEM: { label: "سیستم", icon: Sparkles, tone: "text-violet-500" },
};

/** Persian relative time — honest coarse buckets, no fabricated precision. */
function relativeTimeFa(iso: string, now: number): string {
  const diffMs = now - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "همین حالا";
  if (minutes < 60) return `${minutes} دقیقه پیش`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ساعت پیش`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "دیروز";
  if (days < 30) return `${days} روز پیش`;
  return new Date(iso).toLocaleDateString("fa-IR");
}

/**
 * The shared bell trigger — identical markup on both presentations so the
 * mobile/desktop switch never remounts a different-looking button.
 *
 * Wave #90 FIX (owner: «ایکون نوتیفیکشن کار نمی‌کند») — the bell NEVER opened
 * in production: Radix's `PopoverTrigger/SheetTrigger asChild` forwards the
 * real trigger props (aria-haspopup, aria-expanded, data-state and the toggle
 * onClick) INTO `BellTrigger` as props, and the old signature destructured
 * only { unread, onOpen } — silently dropping everything Radix sent. The
 * button looked alive, clicked fine, and toggled nothing (verified live: the
 * rendered button had NO data-state and NO aria-haspopup; zero popper mounts).
 * The trigger now spreads EVERY forwarded prop onto the Button and composes
 * its own refresh (`onOpen`) with the incoming toggle instead of swallowing
 * it — so Radix owns open/close state and the panel load stays one click.
 */
type BellTriggerProps = { unread: number; onOpen: () => void } & React.ComponentProps<
  typeof Button
>;

function BellTrigger({ unread, onOpen, ...props }: BellTriggerProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative"
      aria-label={unread > 0 ? `نوتیفیکیشن‌ها — ${unread} خوانده‌نشده` : "نوتیفیکیشن‌ها"}
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        onOpen();
      }}
    >
      <Bell className="size-5" aria-hidden="true" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-0.5 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground"
        >
          {unread > 99 ? "۹۹+" : unread.toLocaleString("fa-IR")}
        </span>
      ) : null}
    </Button>
  );
}

export function NotificationBell() {
  const router = useRouter();
  const { user } = useSettings();
  const isMobile = useIsMobile();
  const [items, setItems] = React.useState<NotificationDto[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  // Wave 67 — phones read notifications in a bottom sheet, desktops in the
  // anchored popover. `useIsMobile` is SSR-safe (undefined → desktop).

  const load = React.useCallback(async () => {
    try {
      const data = await api<NotificationsPageDto>("/api/notifications");
      setItems(data.notifications);
      setUnread(data.unreadCount);
    } catch {
      // Silent — the bell never nags about its own network hiccups; the next
      // poll retries. (Toast noise would be the opposite of notifications.)
    }
  }, []);

  React.useEffect(() => {
    if (!user) return;
    void load();
    const interval = window.setInterval(() => void load(), POLL_INTERVAL_MS);
    const onFocus = () => {
      setNow(Date.now());
      void load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [user, load]);

  // Re-render relative labels once a minute while the panel is open.
  React.useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, [open]);

  const markRead = React.useCallback(
    async (n: NotificationDto, navigate: boolean) => {
      if (n.readAt) {
        if (navigate && n.linkUrl) router.push(n.linkUrl);
        return;
      }
      try {
        await api(`/api/notifications/${n.id}`, { method: "PATCH" });
        setItems((prev) =>
          prev.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x))
        );
        setUnread((u) => Math.max(0, u - 1));
        if (navigate && n.linkUrl) router.push(n.linkUrl);
      } catch {
        toast.error("علامت‌گذاری انجام نشد؛ دوباره تلاش کنید.");
      }
    },
    [router]
  );

  const markAll = async () => {
    setBusy(true);
    try {
      const res = await api<{ markedRead: number }>("/api/notifications/read-all", {
        method: "POST",
      });
      setItems((prev) => prev.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })));
      setUnread(0);
      if (res.markedRead > 0) toast.success(`${res.markedRead} نوتیفیکیشن خوانده شد.`);
    } catch {
      toast.error("انجام نشد؛ کمی بعد دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  };

  const removeOne = async (n: NotificationDto) => {
    try {
      await api(`/api/notifications/${n.id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((x) => x.id !== n.id));
      if (!n.readAt) setUnread((u) => Math.max(0, u - 1));
    } catch {
      toast.error("حذف انجام نشد؛ دوباره تلاش کنید.");
    }
  };

  const openPanel = () => {
    setNow(Date.now());
    void load();
  };

  // Wave 67 — one bell, two presentations: the bottom sheet on phones
  // (full-width, 44px+ rows, safe-area aware) and the anchored popover on
  // desktop. The shared BellTrigger keeps the header button identical.
  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <BellTrigger unread={unread} onOpen={openPanel} />
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="flex h-[85svh] flex-col gap-0 rounded-t-2xl p-0"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {/* Drag handle — the professional bottom-sheet affordance. */}
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/20" aria-hidden="true" />
          <SheetHeader className="border-b px-4 pb-3 pt-2">
            <SheetTitle className="flex items-center justify-between gap-2 text-base">
              <span>
                نوتیفیکیشن‌ها
                {unread > 0 ? (
                  <span className="ms-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold leading-none text-destructive-foreground">
                    {unread.toLocaleString("fa-IR")}
                  </span>
                ) : null}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 text-xs"
                disabled={busy || unread === 0}
                onClick={() => void markAll()}
              >
                <CheckCheck className="size-4" aria-hidden="true" />
                خواندن همه
              </Button>
            </SheetTitle>
            <SheetDescription className="sr-only">
              فهرست نوتیفیکیشن‌های شما — برای رفتن به بخش مربوط، روی هر مورد بزنید.
            </SheetDescription>
          </SheetHeader>
          <NotificationList
            items={items}
            now={now}
            onRowClick={(n) => {
              void markRead(n, true);
              setOpen(false);
            }}
            onDelete={(n) => void removeOne(n)}
          />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <BellTrigger unread={unread} onOpen={openPanel} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">نوتیفیکیشن‌ها</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            disabled={busy || unread === 0}
            onClick={() => void markAll()}
          >
            <CheckCheck className="size-3.5" aria-hidden="true" />
            علامت‌گذاری همه
          </Button>
        </div>
        <NotificationList
          items={items}
          now={now}
          onRowClick={(n) => void markRead(n, true)}
          onDelete={(n) => void removeOne(n)}
          compact
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The shared notification rows — one list, two presentations. `compact` is
 * the desktop popover density; the mobile sheet uses taller rows, a larger
 * unread dot, no truncate on the title (long Persian titles wrap instead of
 * losing their tail) and a visible 40px delete target.
 */
function NotificationList({
  items,
  now,
  onRowClick,
  onDelete,
  compact,
}: {
  items: NotificationDto[];
  now: number;
  onRowClick: (n: NotificationDto) => void;
  onDelete: (n: NotificationDto) => void;
  compact?: boolean;
}) {
  return (
    <div
      className={compact ? "max-h-80 overflow-y-auto" : "min-h-0 flex-1 overflow-y-auto"}
      role="list"
      aria-label="فهرست نوتیفیکیشن‌ها"
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <Bell className="size-8 text-muted-foreground/50" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">فعلاً خبری نیست.</p>
          <p className="text-xs text-muted-foreground/70">
            رویدادهای مهم — ادغام ایده، ثبت امتیاز و ثبت فرصت — اینجا اطلاع داده می‌شوند.
          </p>
        </div>
      ) : (
        items.map((n) => {
          const meta = TYPE_META[n.type] ?? TYPE_META.SYSTEM;
          const Icon = meta.icon;
          return (
            <div
              key={n.id}
              role="listitem"
              className={cn(
                "group relative flex cursor-pointer gap-3 border-b transition-colors last:border-b-0 hover:bg-accent/50",
                compact ? "px-4 py-3" : "min-h-[4.25rem] px-5 py-4",
                !n.readAt && "bg-primary/5"
              )}
              onClick={() => onRowClick(n)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid shrink-0 place-items-center rounded-lg bg-foreground/[0.04]",
                  compact ? "size-8" : "size-9"
                )}
              >
                <Icon className={cn("size-4", meta.tone)} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <p
                    className={cn(
                      !compact ? "leading-6" : "truncate",
                      "text-sm",
                      !n.readAt ? "font-semibold" : "font-medium text-foreground/80"
                    )}
                  >
                    {n.title}
                  </p>
                  {!n.readAt ? (
                    <span
                      aria-label="خوانده‌نشده"
                      className={cn(
                        "mt-1.5 shrink-0 rounded-full bg-destructive",
                        compact ? "size-2" : "size-2.5"
                      )}
                    />
                  ) : null}
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">
                  {n.body}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground/70">
                  {relativeTimeFa(n.createdAt, now)}
                </p>
              </div>
              <button
                type="button"
                aria-label="حذف این نوتیفیکیشن"
                className={cn(
                  "grid shrink-0 place-items-center self-center rounded-lg text-muted-foreground/50 transition-colors hover:bg-destructive/10 hover:text-destructive",
                  compact
                    ? "absolute left-2 top-2 size-7 text-muted-foreground/0 group-hover:text-muted-foreground/60"
                    : "size-10"
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(n);
                }}
              >
                <Trash2 className={compact ? "size-3.5" : "size-4"} aria-hidden="true" />
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}