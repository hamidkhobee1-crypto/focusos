import { MergedTabs } from "@/components/shared/merged-tabs";
import RisksSection from "./sections/risks-section";
import DecisionsSection from "./sections/decisions-section";
import EvidenceSection from "./sections/evidence-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The risk and
 * knowledge story is ONE surface now: the risk register, the decision
 * history and the evidence vault live together as tabs on /risks. The old
 * /decisions and /evidence routes redirect here so no bookmark,
 * notification deep-link or test ever breaks. Each tab keeps its own
 * PageHeader, voice guide and real data — nothing is lost, the menu is just
 * calmer.
 */
const TABS = [
  { key: "risks", label: "ریسک‌ها", href: "/risks" },
  { key: "decisions", label: "تاریخچه تصمیم‌ها", href: "/risks" },
  { key: "evidence", label: "اسناد و شواهد", href: "/risks" },
] as const;

export default async function RisksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های ریسک و دانش" />
      {active === "decisions" ? (
        <DecisionsSection />
      ) : active === "evidence" ? (
        <EvidenceSection />
      ) : (
        <RisksSection />
      )}
    </div>
  );
}
