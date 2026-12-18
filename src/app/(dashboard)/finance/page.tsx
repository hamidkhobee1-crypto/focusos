import { MergedTabs } from "@/components/shared/merged-tabs";
import FinanceSection from "./sections/finance-section";
import OpportunitiesSection from "./sections/opportunities-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The money story
 * is ONE surface now: the finance ledger and the revenue-opportunity radar
 * live together as tabs on /finance. The old /opportunities route redirects
 * here so no bookmark, notification deep-link or test ever breaks. Each tab
 * keeps its own PageHeader, voice guide and real data — nothing is lost, the
 * menu is just calmer.
 */
const TABS = [
  { key: "money", label: "مالی", href: "/finance" },
  { key: "opportunities", label: "فرصت‌های درآمدی", href: "/finance" },
] as const;

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های مالی و فرصت‌ها" />
      {active === "opportunities" ? <OpportunitiesSection /> : <FinanceSection />}
    </div>
  );
}
