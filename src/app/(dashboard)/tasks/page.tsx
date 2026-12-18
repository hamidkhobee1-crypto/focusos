import { MergedTabs } from "@/components/shared/merged-tabs";
import TasksSection from "./sections/tasks-section";
import PlanSection from "./sections/plan-section";
import FocusSection from "./sections/focus-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: the execution day is ONE surface — the
 * task list and the AI daily plan as tabs on /tasks.
 * Wave #90 — «ادغام ایده تا اجرا» (owner request: the execution group still
 * showed too many sub-items): the focus timer joins the SAME route as a third
 * tab, so the sidebar group calms down to 4 items. The old /focus route
 * redirects here (/?taskId=… deep-links included) so no bookmark,
 * notification deep-link or test ever breaks. Each tab keeps its own
 * PageHeader, voice guide and real data — nothing is lost, the menu is just
 * calmer.
 */
const TABS = [
  { key: "tasks", label: "وظایف", href: "/tasks" },
  { key: "plan", label: "برنامهٔ امروز", href: "/tasks" },
  { key: "focus", label: "تمرکز", href: "/tasks" },
] as const;

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های وظایف و برنامه" />
      {active === "plan" ? (
        <PlanSection />
      ) : active === "focus" ? (
        <FocusSection />
      ) : (
        <TasksSection />
      )}
    </div>
  );
}
