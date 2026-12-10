import {
  Activity,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  CircleHelp,
  FlaskConical,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  Radar,
  Settings,
  ShieldAlert,
  Timer,
  UserRound,
  Wallet,
} from "lucide-react";

/**
 * Single source of truth for FocusOS navigation (extracted from app-shell in
 * decision #41 so the command palette and the sidebar render the same groups
 * without circular imports).
 *
 * Grouped, color-coded navigation (decision #40) — sections are organized into
 * six thematic groups with a tinted group header (dot + label) and a
 * consistent ordering: ایده → اجرا → درآمد → ریسک/دانش → پایش → حساب.
 */
export const NAV_GROUPS = [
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
      { href: "/ai-status", label: "وضعیت هوش مصنوعی", icon: Activity },
      { href: "/help", label: "راهنما", icon: CircleHelp },
    ],
  },
] as const;

/** Static class strings per group tone — Tailwind needs literal classes. */
export const GROUP_TONES: Record<string, { dot: string; header: string }> = {
  primary: { dot: "bg-primary", header: "text-primary" },
  emerald: { dot: "bg-emerald-500", header: "text-emerald-600 dark:text-emerald-400" },
  amber: { dot: "bg-amber-500", header: "text-amber-600 dark:text-amber-400" },
  rose: { dot: "bg-rose-500", header: "text-rose-600 dark:text-rose-400" },
  violet: { dot: "bg-violet-500", header: "text-violet-600 dark:text-violet-400" },
  sky: { dot: "bg-sky-500", header: "text-sky-600 dark:text-sky-400" },
};

/** Mobile bottom-nav primary slots (spec: ≤5 items + More). */
export const MOBILE_PRIMARY = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/ideas", label: "ایده‌ها", icon: Lightbulb },
  { href: "/planner", label: "برنامه", icon: CalendarDays },
  { href: "/focus", label: "تمرکز", icon: Timer },
] as const;

/** Window event name used to open the command palette from anywhere. */
export const COMMAND_PALETTE_EVENT = "focusos:command-palette";

/** Open the global command palette programmatically. */
export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_EVENT));
  }
}
