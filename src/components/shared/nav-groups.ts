import {
  BarChart3,
  Bot,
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
  PauseCircle,
  Radar,
  RefreshCcw,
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
 * Grouped navigation (decision #40, ordering: ایده → اجرا → درآمد → ریسک/دانش
 * → پایش → حساب) — decision #61 (owner request «رنگی نباشد»): the per-group
 * color tone system (GROUP_TONES with emerald/amber/rose/violet/sky dots and
 * tinted tiles) is REMOVED entirely. The sidebar and the command palette are
 * monochrome now — hierarchy comes from typography, spacing and the neutral
 * active state, never from color. NAV_GROUPS carries no tone field anymore.
 */
export const NAV_GROUPS = [
  {
    key: "core",
    label: "مسیر ایده",
    items: [
      { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
      { href: "/ideas", label: "صندوق ایده‌ها", icon: Lightbulb },
      { href: "/scoring", label: "هوشمندی ایده‌ها", icon: Gauge },
    ],
  },
  {
    key: "execution",
    label: "اجرا و پروژه",
    items: [
      { href: "/projects", label: "پروژه‌ها", icon: FolderKanban },
      { href: "/experiments", label: "اعتبارسنجی بازار", icon: FlaskConical },
      { href: "/tasks", label: "وظایف", icon: ListChecks },
      { href: "/planner", label: "برنامه روزانه", icon: CalendarDays },
      { href: "/focus", label: "تمرکز", icon: Timer },
      // Wave #80 — «دفتر توقف‌ها»: the Recovery engine's own surface. A
      // pause is never silent and never forgotten — the ledger is where
      // every stop's reason, category and resume path lives.
      { href: "/pauses", label: "دفتر توقف‌ها", icon: PauseCircle },
      // Wave #82 — «اجرا و یادگیری سازگار»: the Bounded Persistence Engine
      // and the Strategy Memory Engine's own surface — caps that stop the
      // METHOD (never the goal) and a memory that advises with real samples.
      { href: "/adaptive", label: "اجرا و یادگیری", icon: RefreshCcw },
      { href: "/agent", label: "ایجنت هوشمند", icon: Bot },
    ],
  },
  {
    key: "revenue",
    label: "درآمد و مالی",
    items: [
      { href: "/opportunities", label: "فرصت‌های درآمدی", icon: Radar },
      { href: "/finance", label: "مالی", icon: Wallet },
    ],
  },
  {
    key: "risk",
    label: "ریسک و دانش",
    items: [
      { href: "/risks", label: "ریسک‌ها", icon: ShieldAlert },
      { href: "/evidence", label: "اسناد و شواهد", icon: FolderOpen },
      { href: "/decisions", label: "تاریخچه تصمیم‌ها", icon: GitBranch },
    ],
  },
  {
    key: "review",
    label: "پایش و بهبود",
    items: [
      { href: "/reports", label: "گزارش‌ها", icon: BarChart3 },
      { href: "/weekly-review", label: "بازنگری هفتگی", icon: CalendarCheck2 },
    ],
  },
  {
    key: "account",
    label: "حساب و تنظیمات",
    items: [
      { href: "/profile", label: "پروفایل عملیاتی", icon: UserRound },
      { href: "/settings", label: "تنظیمات", icon: Settings },
      // Wave #84 — «وضعیت هوش مصنوعی را در بخش تنظیمات ادغام کن»: the
      // standalone /ai-status page merged into the settings page as the
      // AiStatusPanel card; the nav entry is gone by design, the content
      // lives one click away inside تنظیمات.
      { href: "/help", label: "راهنما", icon: CircleHelp },
    ],
  },
] as const;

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
