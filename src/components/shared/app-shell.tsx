"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "@/components/shared/theme-provider";
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CircleHelp,
  Ellipsis,
  FlaskConical,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Radar,
  Settings,
  ShieldAlert,
  Sun,
  Timer,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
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
import { SettingsProvider, useSettings } from "./settings-context";
import { AssistantWidget } from "./assistant-widget";
import { NotificationBell } from "./notification-bell";
import { UserAvatar } from "./user-avatar";

/**
 * Grouped, color-coded navigation (decision #40) — 18 flat entries grew too
 * long for one scan, so sections are organized into six thematic groups with
 * a tinted group header (dot + label) and a consistent ordering:
 * ایده → اجرا → درآمد → ریسک/دانش → پایش → حساب.
 */
const NAV_GROUPS = [
  {
    key: "core",
    label: "مسیر ایده",
    tone: "primary",
    items: [
      { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
      { href: "/ideas", label: "صندوق ایده‌ها", icon: Lightbulb },
      { href: "/scoring", label: "هوشمندی ایده‌ها", icon: Gauge },
    ],
  },
  {
    key: "execution",
    label: "اجرا و پروژه",
    tone: "emerald",
    items: [
      { href: "/projects", label: "پروژه‌ها", icon: FolderKanban },
      { href: "/experiments", label: "اعتبارسنجی بازار", icon: FlaskConical },
      { href: "/tasks", label: "وظایف", icon: ListChecks },
      { href: "/planner", label: "برنامه روزانه", icon: CalendarDays },
      { href: "/focus", label: "تمرکز", icon: Timer },
    ],
  },
  {
    key: "revenue",
    label: "درآمد و مالی",
    tone: "amber",
    items: [
      { href: "/opportunities", label: "فرصت‌های درآمدی", icon: Radar },
      { href: "/finance", label: "مالی", icon: Wallet },
    ],
  },
  {
    key: "risk",
    label: "ریسک و دانش",
    tone: "rose",
    items: [
      { href: "/risks", label: "ریسک‌ها", icon: ShieldAlert },
      { href: "/evidence", label: "اسناد و شواهد", icon: FolderOpen },
      { href: "/decisions", label: "تاریخچه تصمیم‌ها", icon: GitBranch },
    ],
  },
  {
    key: "review",
    label: "پایش و بهبود",
    tone: "violet",
    items: [
      { href: "/reports", label: "گزارش‌ها", icon: BarChart3 },
      { href: "/weekly-review", label: "بازنگری هفتگی", icon: CalendarCheck2 },
    ],
  },
  {
    key: "account",
    label: "حساب و تنظیمات",
    tone: "sky",
    items: [
      { href: "/profile", label: "پروفایل عملیاتی", icon: UserRound },
      { href: "/settings", label: "تنظیمات", icon: Settings },
      { href: "/help", label: "راهنما", icon: CircleHelp },
    ],
  },
] as const;

/** Static class strings per group tone — Tailwind needs literal classes. */
const GROUP_TONES: Record<string, { dot: string; header: string }> = {
  primary: { dot: "bg-primary", header: "text-primary" },
  emerald: { dot: "bg-emerald-500", header: "text-emerald-600 dark:text-emerald-400" },
  amber: { dot: "bg-amber-500", header: "text-amber-600 dark:text-amber-400" },
  rose: { dot: "bg-rose-500", header: "text-rose-600 dark:text-rose-400" },
  violet: { dot: "bg-violet-500", header: "text-violet-600 dark:text-violet-400" },
  sky: { dot: "bg-sky-500", header: "text-sky-600 dark:text-sky-400" },
};

/** Mobile bottom-nav primary slots (spec: ≤5 items + More). */
const MOBILE_PRIMARY = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/ideas", label: "ایده‌ها", icon: Lightbulb },
  { href: "/planner", label: "برنامه", icon: CalendarDays },
  { href: "/focus", label: "تمرکز", icon: Timer },
] as const;

const SIDEBAR_STORAGE_KEY = "focusos.sidebar";

function BrandBlock({ compact }: { compact: boolean }) {
  return (
    <div className={cn("flex items-center gap-2 px-2 py-1", compact && "justify-center px-0")}>
      <img src="/icon.svg" alt="FocusOS" className="size-8 shrink-0" />
      {!compact ? (
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">FocusOS</p>
          <p className="truncate text-xs text-muted-foreground">از ایده تا نتیجه واقعی</p>
        </div>
      ) : null}
    </div>
  );
}

function NavList({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="ناوبری اصلی" className="flex-1 overflow-y-auto px-2 py-2">
      {NAV_GROUPS.map((group, gi) => {
        const tone = GROUP_TONES[group.tone] ?? GROUP_TONES.primary;
        return (
          <div key={group.key} className={cn(gi > 0 && "mt-1 border-t border-sidebar-border/60 pt-2")}>
            {compact ? (
              <p
                className="mb-1 flex justify-center"
                title={group.label}
                aria-label={group.label}
              >
                <span className={cn("size-2 rounded-full", tone.dot)} aria-hidden="true" />
              </p>
            ) : (
              <p
                className={cn(
                  "mb-1 flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold tracking-wide",
                  tone.header
                )}
              >
                <span className={cn("size-1.5 rounded-full", tone.dot)} aria-hidden="true" />
                {group.label}
              </p>
            )}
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
                    "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                    compact && "justify-center px-0",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-sm"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                  )}
                  title={compact ? item.label : undefined}
                >
                  <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                  {!compact ? <span className="truncate">{item.label}</span> : <span className="sr-only">{item.label}</span>}
                </Link>
              );
            })}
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
      <div className="border-b border-sidebar-border px-3 py-4">
        <BrandBlock compact={compact} />
      </div>
      <NavList compact={compact} onNavigate={onNavigate} />
      <div className="border-t border-sidebar-border px-3 py-3">
        {compact ? (
          <UserAvatar
            name={user?.name}
            avatar={user?.avatar}
            className="mx-auto size-9"
            fallbackClassName="text-sm font-bold"
          />
        ) : (
          <div className="flex items-center gap-3">
            <UserAvatar
              name={user?.name}
              avatar={user?.avatar}
              className="size-9 shrink-0"
              fallbackClassName="text-sm font-bold"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user?.name ?? "کاربر"}</p>
              <p className="truncate text-xs text-muted-foreground">{user?.email ?? ""}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const toggle = () => {
    const next = resolvedTheme === "dark" ? "LIGHT" : "DARK";
    setTheme(next);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={mounted && resolvedTheme === "dark" ? "تغییر به حالت روشن" : "تغییر به حالت تاریک"}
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
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors",
                active
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label="بقیه بخش‌ها"
          className="flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <Ellipsis className="size-5" aria-hidden="true" />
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
          <SheetContent side="right" className="w-72 gap-0 p-0 sm:max-w-xs">
            <SheetHeader className="border-b border-sidebar-border p-0 py-4">
              <SheetTitle className="sr-only">ناوبری FocusOS</SheetTitle>
              <SheetClose className="absolute top-4 left-4 rounded-md p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                <X className="size-4" aria-hidden="true" />
                <span className="sr-only">بستن</span>
              </SheetClose>
            </SheetHeader>
            <div className="h-[calc(100%-4rem)]">
              <SidebarBody compact={false} onNavigate={() => setMobileOpen(false)} />
            </div>
          </SheetContent>
        </Sheet>

        {/* Floating AI guide — available on every dashboard page. */}
        <AssistantWidget />
      </div>
    </SettingsProvider>
  );
}
