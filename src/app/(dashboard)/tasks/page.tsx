import { MergedTabs } from "@/components/shared/merged-tabs";
import TasksSection from "./sections/tasks-section";
import PlanSection from "./sections/plan-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The execution
 * day is ONE surface now: the task list and the AI daily plan live together
 * as tabs on /tasks. The old /planner route redirects here so no bookmark,
 * notification deep-link or test ever breaks. Each tab keeps its own
 * PageHeader, voice guide and real data — nothing is lost, the menu is just
 * calmer.
 */
const TABS = [
  { key: "tasks", label: "وظایف", href: "/tasks" },
  { key: "plan", label: "برنامهٔ امروز", href: "/tasks" },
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
      {active === "plan" ? <PlanSection /> : <TasksSection />}
    </div>
  );
}
