import { MergedTabs } from "@/components/shared/merged-tabs";
import ReportsSection from "./sections/reports-section";
import WeeklySection from "./sections/weekly-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The review story
 * is ONE surface now: the reports and the weekly retrospective live together
 * as tabs on /reports. The old /weekly-review route redirects here so no
 * bookmark, notification deep-link or test ever breaks. Each tab keeps its
 * own PageHeader, voice guide and real data — nothing is lost, the menu is
 * just calmer.
 */
const TABS = [
  { key: "reports", label: "گزارش‌ها", href: "/reports" },
  { key: "weekly", label: "بازنگری هفتگی", href: "/reports" },
] as const;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های گزارش و بازنگری" />
      {active === "weekly" ? <WeeklySection /> : <ReportsSection />}
    </div>
  );
}
