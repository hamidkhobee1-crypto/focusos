import { MergedTabs } from "@/components/shared/merged-tabs";
import AdaptiveSection from "./sections/adaptive-section";
import PausesSection from "./sections/pauses-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The recovery and
 * learning engine is ONE surface now: the Bounded Persistence + Strategy
 * Memory view and the pause ledger live together as tabs on /adaptive. The
 * old /pauses route redirects here so no bookmark, notification deep-link or
 * test ever breaks. Each tab keeps its own PageHeader, voice guide and real
 * data — nothing is lost, the menu is just calmer.
 */
const TABS = [
  { key: "learning", label: "یادگیری و سازگاری", href: "/adaptive" },
  { key: "pauses", label: "دفتر توقف‌ها", href: "/adaptive" },
] as const;

export default async function AdaptivePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های اجرا و یادگیری" />
      {active === "pauses" ? <PausesSection /> : <AdaptiveSection />}
    </div>
  );
}
