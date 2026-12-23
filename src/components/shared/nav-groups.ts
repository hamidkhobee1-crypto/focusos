import {
  BarChart3,
  Bot,
  CalendarDays,
  CircleHelp,
  FolderKanban,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  RefreshCcw,
  Settings,
  ShieldAlert,
  Target,
  Wallet,
} from "lucide-react";

/**
 * Single source of truth for FocusOS navigation (extracted from app-shell in
 * decision #41 so the command palette and the sidebar render the same groups
 * without circular imports).
 *
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries across 6 groups and the sub-items confused the user). The sidebar
 * consolidates along the product's own funnel — خانه → ایده تا اجرا →
 * درآمد و ریسک → پایش و حساب. Related surfaces moved UNDER ONE ROUTE as
 * honest tabs (each tab keeps its own PageHeader, voice guide and real
 * data; old routes redirect, nothing is lost):
 *   /ideas    = صندوق ایده‌ها + هوشمندی ایده‌ها (old /scoring)
 *   /tasks    = وظایف + برنامهٔ امروز (old /planner)
 *   /adaptive = یادگیری و سازگاری + دفتر توقف‌ها (old /pauses)
 *   /finance  = مالی + فرصت‌های درآمدی (old /opportunities)
 *   /risks    = ریسک‌ها + تصمیم‌ها + اسناد و شواهد (old /decisions, /evidence)
 *   /reports  = گزارش‌ها + بازنگری هفتگی (old /weekly-review)
 *   /settings = تنظیمات + نمای عملیاتی (old /profile)
 * Wave #90 — «ادغام ایده تا اجرا» (owner request: the execution group still
 * showed too many sub-items): market validation joined /ideas as a tab
 * (old /experiments) and the focus timer joined /tasks as a tab (old
 * /focus). The funnel is unchanged — the group now holds exactly 4 items:
 * Grouped navigation ordering preserved from decision #40 (ایده → اجرا →
 * درآمد → ریسک → پایش → حساب) and decision #61 (owner request
 * «رنگی نباشد»): fully monochrome — hierarchy comes from typography,
 * spacing and the neutral active state, never from color.
 */
export const NAV_GROUPS = [
  {
    key: "home",
    label: "خانه",
    items: [
      { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
      { href: "/agent", label: "ایجنت هوشمند", icon: Bot },
    ],
  },
  {
    key: "execution",
    label: "ایده تا اجرا",
    items: [
      // Wave 0.27.0-B — «اهداف و نتایج»: the measurable top half of the
      // Vision→Evidence chain joins the funnel at its head — the objective is
      // what the idea-to-execution work is ultimately FOR.
      { href: "/objectives", label: "اهداف و نتایج", icon: Target },
      { href: "/ideas", label: "ایده‌ها", icon: Lightbulb },
      { href: "/projects", label: "پروژه‌ها", icon: FolderKanban },
      { href: "/tasks", label: "وظایف و برنامه", icon: ListChecks },
      // Wave #82/#86 — «اجرا و یادگیری سازگار»: the Bounded Persistence
      // Engine, the Strategy Memory and the pause ledger live together as
      // tabs — caps that stop the METHOD (never the goal), a memory that
      // advises with real samples, and a pause that is never forgotten.
      { href: "/adaptive", label: "اجرا و یادگیری", icon: RefreshCcw },
    ],
  },
  {
    key: "revenue-risk",
    label: "درآمد و ریسک",
    items: [
      { href: "/finance", label: "مالی و فرصت‌ها", icon: Wallet },
      { href: "/risks", label: "ریسک و دانش", icon: ShieldAlert },
    ],
  },
  {
    key: "review-account",
    label: "پایش و حساب",
    items: [
      { href: "/reports", label: "گزارش و بازنگری", icon: BarChart3 },
      { href: "/settings", label: "تنظیمات", icon: Settings },
      { href: "/help", label: "راهنما", icon: CircleHelp },
    ],
  },
] as const;

/**
 * Mobile bottom-nav primary slots (spec: ≤5 items + More).
 * Wave #90 — /focus became a tab of /tasks, so the fourth slot follows the
 * funnel itself: پروژه‌ها. Tab deep-links stay reachable via «بیشتر».
 */
export const MOBILE_PRIMARY = [
  { href: "/dashboard", label: "داشبورد", icon: LayoutDashboard },
  { href: "/ideas", label: "ایده‌ها", icon: Lightbulb },
  { href: "/tasks", label: "وظایف", icon: ListChecks },
  { href: "/projects", label: "پروژه‌ها", icon: FolderKanban },
] as const;

/** Window event name used to open the command palette from anywhere. */
export const COMMAND_PALETTE_EVENT = "focusos:command-palette";

/** Open the global command palette programmatically. */
export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_EVENT));
  }
}
