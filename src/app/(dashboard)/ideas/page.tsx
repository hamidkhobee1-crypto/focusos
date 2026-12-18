import { MergedTabs } from "@/components/shared/merged-tabs";
import IdeasSection from "./sections/ideas-section";
import ScoringSection from "./sections/scoring-section";
import ExperimentsSection from "./sections/experiments-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: the idea journey is ONE surface — the
 * idea box and the idea-scoring intelligence as tabs on /ideas.
 * Wave #90 — «ادغام ایده تا اجرا» (owner request: the execution group still
 * showed too many sub-items): the market-validation surface joins the SAME
 * route as a third tab, so the sidebar group calms down to 4 items. The old
 * /experiments route redirects here so no bookmark, deep-link or test ever
 * breaks. Each tab keeps its own PageHeader, voice guide and real data —
 * nothing is lost, the menu is just calmer.
 */
const TABS = [
  { key: "ideas", label: "صندوق ایده‌ها", href: "/ideas" },
  { key: "scoring", label: "هوشمندی ایده‌ها", href: "/ideas" },
  { key: "experiments", label: "اعتبارسنجی بازار", href: "/ideas" },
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
      {active === "scoring" ? (
        <ScoringSection />
      ) : active === "experiments" ? (
        <ExperimentsSection />
      ) : (
        <IdeasSection />
      )}
    </div>
  );
}
