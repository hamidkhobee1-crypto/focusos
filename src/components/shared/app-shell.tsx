"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "@/components/shared/theme-provider";
import { getThemePreset, nextThemeInCycle } from "@/lib/theme";
import {
  BookOpen,
  ChevronDown,
  Ellipsis,
  LogOut,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  PenLine,
  Search,
  Sun,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { ensureServiceWorker } from "@/lib/push-client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatFa } from "@/components/shared/format";
import { MOBILE_PRIMARY, NAV_GROUPS } from "./nav-groups";
import { CommandPalette, CommandPaletteTrigger } from "./command-palette";
import { SettingsProvider, useSettings } from "./settings-context";
import { AssistantWidget } from "./assistant-widget";
import { NotificationBell } from "./notification-bell";
import { AgentHeartbeat, AgentIndicator } from "./agent-indicator";
import { UserAvatar } from "./user-avatar";

/**
 * Sidebar navigation — groups + tones live in ./nav-groups (decision #41:
 * shared with the command palette so both stay in sync).
 * Decision #41: groups are collapsible (accordion) so the sidebar takes less
 * vertical space; the open/closed state per group is persisted and the group
 * holding the active page always stays reachable (auto-expanded on navigation).
 * Decision #53 (owner request — menu redesign): calm professional hierarchy —
 * neutral group headers with letter-spaced labels, per-item icon TILES with a
 * subtle tone tint, a logical-start accent bar + tinted row for the active
 * page, lighter 1.9-stroke icons and tabular fa counts. Click targets ≥36px
 * and the same components serve the desktop rail, the compact rail and the
 * mobile sheet (one responsive contract, three presentations).
 * Decision #61 (owner feedback — «رنگی نباشد ولی واکنشگرا و زیباتر باشد»):
 * the menu goes FULLY monochrome — no per-group colors anywhere (the tone
 * system is deleted from nav-groups). Hierarchy is typography + spacing:
 * 14px menu labels on 40px rows (44px in compact), 11px letter-spaced group
 * headers with hover feedback, an inverted neutral tile for the active item
 * (bg-foreground → icon flips to background) + a soft neutral row tint and
 * a logical-start bar. Reactive by construction: every row/chevron carries
 * hover transitions, press scale (active:scale) and visible focus rings.
 * Wave 0.42.0 (owner feedback — «فونت منو کناری باید بزرگتر و حرفه‌ای‌تر
 * باشد و با آیکون‌های زیبا و خط حرفه‌ای جدا باشد»): labels grow to 15px
 * semibold (tracking-tight) on 44px rows in BOTH rails, group headers to
 * 12px with a wider track, icon tiles 28px → 32px with 18px glyphs, and
 * every group gets a real professional hairline (full sidebar-border token)
 * with breathing room — the same monochrome token system, just calmer,
 * bigger and better separated.
 * The creator attribution moves to the VERY BOTTOM (below the user card) as
 * a readable signature card — «سازنده: Dr.Hamid» at 12px bold, never a lost
 * mid-sidebar 10px whisper. The mobile sheet drops the duplicate radix close
 * button that used to overlap the brand block.
 */

const SIDEBAR_STORAGE_KEY = "focusos.sidebar";
const NAV_GROUPS_STORAGE_KEY = "focusos.nav-groups";

function BrandBlock({ compact }: { compact: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5 px-2 py-1", compact && "justify-center px-0")}>
      <img
        src="/icon.svg"
        alt="FocusOS"
        className="size-9 shrink-0 rounded-xl shadow-sm ring-1 ring-sidebar-border"
      />
      {!compact ? (
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight">FocusOS</p>
          <p className="truncate text-[11px] leading-4 text-muted-foreground">از ایده تا نتیجه واقعی</p>
        </div>
      ) : null}
    </div>
  );
}

function NavList({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  // The desktop rail and the mobile sheet BOTH mount a NavList — panel ids
  // must be unique per instance (duplicate ids broke aria-controls and made
  // getElementById land on the other instance's panel).
  const instanceId = React.useId();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  // Trivial scan (6 groups × a few links) — no memoization needed.
  const activeGroupKey =
    NAV_GROUPS.find((group) => group.items.some((item) => isActive(item.href)))?.key ?? null;

  /** null = not hydrated yet (SSR-safe: render every group expanded). */
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean> | null>(null);

  React.useEffect(() => {
    let saved: Record<string, boolean> | null = null;
    try {
      const raw = window.localStorage.getItem(NAV_GROUPS_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // Storage unavailable — fall through to the default below.
    }
    // Wave #86 — first visit (no saved state): ALL groups open. The menu is
    // consolidated now (4 groups / 13 items) and the owner's complaint was
    // exactly the confusion of buried sub-items — nothing is hidden by
    // default; a group can still be collapsed by hand and that persists.
    setOpenGroups(saved ?? Object.fromEntries(NAV_GROUPS.map((g) => [g.key, true])));
     
  }, []);

  // Navigating into a collapsed group (bottom-nav, palette, deep link) must
  // reveal the active page — auto-expand, never auto-collapse.
  React.useEffect(() => {
    if (!activeGroupKey) return;
    setOpenGroups((prev) => (prev && prev[activeGroupKey] ? prev : { ...(prev ?? {}), [activeGroupKey]: true }));
  }, [activeGroupKey]);

  // Wave 0.43.1 — the sw.js NAVIGATION GUARD (5xx documents → the branded
  // /temporary.html page, the 0.43.0 owner request) must protect EVERY
  // browser, not only push-enabled ones: the sw used to register solely from
  // the push settings card (wave #74), so a browser without phone push would
  // still have seen the raw Cloudflare 1102 page. Registration is idempotent
  // (the push card reuses the SAME call) and deliberately silent on failure —
  // the guard is an enhancement, never a requirement.
  React.useEffect(() => {
    ensureServiceWorker().catch(() => {});
  }, []);

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => {
      // Flip the CURRENT effective state — missing key means collapsed
      // (same default as isOpen below), never assume it was open.
      const next = { ...(prev ?? {}), [key]: !(prev?.[key] ?? false) };
      try {
        window.localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore persistence failures.
      }
      return next;
    });
  };

  const isOpen = (key: string) => (openGroups ? (openGroups[key] ?? false) : true);

  return (
    <nav aria-label="ناوبری اصلی" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
      {NAV_GROUPS.map((group, gi) => {
        const open = compact ? true : isOpen(group.key);
        // Wave 0.42.0 — a real professional hairline between groups: the
        // full sidebar-border token (same strength as the brand/user card
        // borders) with generous breathing room, so each group reads as its
        // own calm section.
        return (
          <div key={group.key} className={cn(gi > 0 && "mt-3 border-t border-sidebar-border pt-3")}>
            {compact ? (
              <p
                className="mb-1.5 flex justify-center"
                title={group.label}
                aria-label={group.label}
              >
                <span className="size-1.5 rounded-full bg-foreground/30" aria-hidden="true" />
              </p>
            ) : (
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                aria-expanded={open}
                aria-controls={`${instanceId}-nav-group-${group.key}`}
                className="group/g mb-1.5 flex w-full items-center gap-2 rounded-md px-2.5 py-2 transition-colors duration-150 hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="flex-1 truncate text-start text-xs font-bold tracking-wider text-muted-foreground transition-colors duration-150 group-hover/g:text-foreground">
                  {group.label}
                </span>
                <span
                  className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground/70"
                  aria-hidden="true"
                >
                  {formatFa(group.items.length)}
                </span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200",
                    !open && "rotate-90"
                  )}
                  aria-hidden="true"
                />
              </button>
            )}
            <div
              id={`${instanceId}-nav-group-${group.key}`}
              className="space-y-1"
              role="presentation"
              hidden={!open}
            >
              {group.items.map((item) => {
                const active = isActive(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex h-11 items-center gap-3 rounded-lg px-2.5 text-[15px] font-semibold tracking-tight transition-all duration-150 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
                      compact && "justify-center px-0",
                      active
                        ? "bg-foreground/[0.07] font-semibold text-foreground"
                        : "text-sidebar-foreground/80 hover:bg-foreground/[0.05] hover:text-foreground"
                    )}
                    title={compact ? item.label : undefined}
                  >
                    {/* Active accent bar on the logical START edge (right side
                        in RTL) — a calm neutral marker, never a color fill. */}
                    {active && !compact ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-[7px] start-0 w-[3px] rounded-full bg-foreground/80"
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-md transition-colors duration-150",
                        active
                          ? "bg-foreground text-background shadow-sm"
                          : "bg-foreground/[0.05] text-sidebar-foreground/70 group-hover:bg-foreground/10 group-hover:text-foreground",
                        compact && "size-9"
                      )}
                    >
                      <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    {!compact ? (
                      <span className="truncate">{item.label}</span>
                    ) : (
                      <span className="sr-only">{item.label}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarBody({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const { user } = useSettings();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="shrink-0 border-b border-sidebar-border px-3 py-4">
        <BrandBlock compact={compact} />
      </div>
      <NavList compact={compact} onNavigate={onNavigate} />
      <div className="shrink-0 border-t border-sidebar-border px-3 py-3">
        {compact ? (
          <UserAvatar
            name={user?.name}
            avatar={user?.avatar}
            className="mx-auto size-9"
            fallbackClassName="text-sm font-bold"
          />
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg bg-foreground/[0.03] px-2 py-1.5 ring-1 ring-sidebar-border/60">
            <UserAvatar
              name={user?.name}
              avatar={user?.avatar}
              className="size-8 shrink-0"
              fallbackClassName="text-sm font-bold"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.name ?? "کاربر"}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user?.email ?? ""}</p>
            </div>
          </div>
        )}
      </div>
      {/* Creator attribution (decisions #47 + #61) — the footer credit is the
          LAST element of the sidebar, BELOW the user card, so it reads as the
          app signature on every surface: desktop rail, compact rail and the
          mobile sheet. Owner feedback was «سازنده: Dr.Hamid در وسط و مشخص
          نیست» — it used to be a 10px muted whisper floating mid-sidebar.
          Now: a bordered neutral card with a pen glyph, the visible label
          «سازنده:» and the 12px bold ltr name; the compact rail keeps a
          centered 11px semibold name. Locked by tests/unit/attribution.test.ts
          (strings «ساختهٔ» + «Dr.Hamid» must survive). */}
      <div className="shrink-0 border-t border-sidebar-border px-3 pb-3 pt-2">
        {compact ? (
          <p className="text-center text-[11px] font-semibold leading-4 text-foreground/80" dir="ltr">
            Dr.Hamid
          </p>
        ) : (
          <div
            title="ساختهٔ Dr.Hamid"
            className="flex items-center gap-1.5 rounded-lg border border-sidebar-border bg-foreground/[0.04] px-2.5 py-2"
          >
            <PenLine className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">سازنده:</span>
            <span
              className="min-w-0 flex-1 truncate text-[12px] font-bold leading-4 text-foreground"
              dir="ltr"
            >
              Dr.Hamid
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Decision #48 (owner request) — the header button is a FULL theme
  // carousel: each click advances through every preset in the merged order
  // (OfficeFlow pack first) and wraps around — no longer a light/dark
  // toggle. The sun/moon glyph keeps indicating the resolved light/dark
  // base; the label announces the NEXT palette by name.
  const next = nextThemeInCycle(theme);
  const nextLabel = getThemePreset(next)?.label ?? next;

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(next)}
      aria-label={mounted ? `تغییر تم — بعدی: ${nextLabel}` : "تغییر تم"}
      title={mounted ? `تم بعدی: ${nextLabel}` : "تغییر تم"}
    >
      {mounted && resolvedTheme === "dark" ? (
        <Sun className="size-5" aria-hidden="true" />
      ) : (
        <Moon className="size-5" aria-hidden="true" />
      )}
    </Button>
  );
}

function UserMenu() {
  const { user } = useSettings();
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  const logout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("خطای شبکه — دوباره تلاش کنید");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-11 gap-2 px-2" aria-label="منوی کاربر">
          <UserAvatar
            name={user?.name}
            avatar={user?.avatar}
            className="size-8"
            fallbackClassName="text-sm font-bold"
          />
          <span className="hidden max-w-28 truncate text-sm sm:inline">{user?.name ?? "کاربر"}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="truncate">{user?.name ?? ""}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user?.email ?? ""}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            router.push("/help");
          }}
        >
          <BookOpen className="size-4" aria-hidden="true" />
          راهنما
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={busy}
          onSelect={(e) => {
            e.preventDefault();
            void logout();
          }}
        >
          <LogOut className="size-4" aria-hidden="true" />
          خروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileBottomNav({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="ناوبری موبایل"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_PRIMARY.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className="flex h-16 flex-col items-center justify-center gap-1"
            >
              {/* Decision #53: active tab = tinted pill behind the icon +
                  primary label — clearer than color-only text switching and
                  still a ≥44px-wide touch target. */}
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 place-items-center rounded-xl transition-colors duration-150",
                  active ? "bg-primary/10" : ""
                )}
              >
                <Icon
                  className={cn(
                    "size-5 transition-colors",
                    active ? "text-primary" : "text-muted-foreground"
                  )}
                  strokeWidth={active ? 2 : 1.9}
                />
              </span>
              <span
                className={cn(
                  "text-[10px] transition-colors",
                  active ? "font-semibold text-primary" : "font-medium text-muted-foreground"
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label="بقیه بخش‌ها"
          className="flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <Ellipsis className="size-5" strokeWidth={1.9} aria-hidden="true" />
          <span>بیشتر</span>
        </button>
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "collapsed") setCollapsed(true);
    } catch {
      // Storage unavailable — default expanded.
    }
    setHydrated(true);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "collapsed" : "expanded");
      } catch {
        // Ignore persistence failures.
      }
      return next;
    });
  };

  return (
    <SettingsProvider>
      {/* Skip-to-content (decision #37): keyboard users must not tab through the
          whole sidebar on every page. First focusable element in the DOM. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg"
      >
        پرش به محتوای اصلی
      </a>
      <div className="flex min-h-screen">
        <aside
          className={cn(
            "sticky top-0 hidden h-screen shrink-0 border-l border-sidebar-border lg:block",
            hydrated && collapsed ? "w-[4.5rem]" : "w-64"
          )}
          aria-label="نوار کناری"
        >
          <SidebarBody compact={hydrated && collapsed} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
            <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-6">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  onClick={() => setMobileOpen(true)}
                  aria-label="باز کردن ناوبری"
                >
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden lg:inline-flex"
                  onClick={toggleCollapsed}
                  aria-label={collapsed ? "باز کردن نوار کناری" : "جمع کردن نوار کناری"}
                >
                  {collapsed ? (
                    <PanelRightOpen className="size-5" aria-hidden="true" />
                  ) : (
                    <PanelRightClose className="size-5" aria-hidden="true" />
                  )}
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <CommandPaletteTrigger />
                <AgentIndicator />
                <NotificationBell />
                <ThemeToggle />
                <UserMenu />
              </div>
            </div>
          </header>

          <main id="main-content" className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-6">{children}</main>
        </div>

        {/* Mobile bottom navigation — 4 primary items + More (spec: ≤5). */}
        <MobileBottomNav onMore={() => setMobileOpen(true)} />

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="right"
            className="w-72 gap-0 p-0 sm:max-w-xs [&>button]:hidden"
          >
            <SheetHeader className="border-b border-sidebar-border p-0 py-4">
              <SheetTitle className="sr-only">ناوبری FocusOS</SheetTitle>
              <SheetClose className="absolute top-4 left-4 rounded-md p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                <X className="size-4" aria-hidden="true" />
                <span className="sr-only">بستن</span>
              </SheetClose>
            </SheetHeader>
            <div className="min-h-0 flex-1">
              <SidebarBody compact={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>

        {/* Global quick-jump palette (decision #41) — ⌘K / Ctrl+K anywhere. */}
        <CommandPalette />

        {/* Floating AI guide — available on every dashboard page. */}
        <AssistantWidget />

        {/* Agent heartbeat (wave #69): silent poller — never renders, never throws. */}
        <AgentHeartbeat />
      </div>
    </SettingsProvider>
  );
}
