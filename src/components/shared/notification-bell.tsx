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
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  Bell,
  CalendarClock,
  Gauge,
  GitMerge,
  Radar,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { api } from "@/components/shared/api-client";
import { toast } from "@/lib/toast";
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

export function NotificationBell() {
  const router = useRouter();
  const { user } = useSettings();
  const [items, setItems] = React.useState<NotificationDto[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());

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

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            unread > 0 ? `نوتیفیکیشن‌ها — ${unread} خوانده‌نشده` : "نوتیفیکیشن‌ها"
          }
          onClick={() => {
            setNow(Date.now());
            void load();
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
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">نوتیفیکیشن‌ها</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            disabled={busy || unread === 0}
            onClick={() => void markAll()}
          >
            علامت‌گذاری همه به‌عنوان خوانده‌شده
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto" role="list" aria-label="فهرست نوتیفیکیشن‌ها">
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
                    "group relative flex cursor-pointer gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-accent/50",
                    !n.readAt && "bg-primary/5"
                  )}
                  onClick={() => void markRead(n, true)}
                >
                  <Icon
                    className={cn("mt-0.5 size-4 shrink-0", meta.tone)}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p
                        className={cn(
                          "truncate text-sm",
                          !n.readAt ? "font-semibold" : "font-medium text-foreground/80"
                        )}
                      >
                        {n.title}
                      </p>
                      {!n.readAt ? (
                        <span
                          aria-label="خوانده‌نشده"
                          className="size-2 shrink-0 rounded-full bg-destructive"
                        />
                      ) : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground/70">
                      {relativeTimeFa(n.createdAt, now)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف این نوتیفیکیشن"
                    className="absolute left-2 top-2 rounded-md p-1 text-muted-foreground/0 transition-colors hover:bg-destructive/10 hover:text-destructive group-hover:text-muted-foreground/60"
                    onClick={(e) => {
                      e.stopPropagation();
                      void removeOne(n);
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
