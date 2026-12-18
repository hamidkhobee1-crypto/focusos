import { MergedTabs } from "@/components/shared/merged-tabs";
import IdeasSection from "./sections/ideas-section";
import ScoringSection from "./sections/scoring-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The idea journey
 * is ONE surface now: the idea box and the idea-scoring intelligence live
 * together as tabs on /ideas. The old /scoring route redirects here so no
 * bookmark, notification deep-link or test ever breaks. Each tab keeps its
 * own PageHeader, voice guide and real data — nothing is lost, the menu is
 * just calmer.
 */
const TABS = [
  { key: "ideas", label: "صندوق ایده‌ها", href: "/ideas" },
  { key: "scoring", label: "هوشمندی ایده‌ها", href: "/ideas" },
] as const;

export default async function IdeasPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های ایده‌ها" />
      {active === "scoring" ? <ScoringSection /> : <IdeasSection />}
    </div>
  );
}
