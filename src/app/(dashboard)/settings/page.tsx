import { MergedTabs } from "@/components/shared/merged-tabs";
import SettingsMain from "./sections/settings-main";
import OperationalSection from "./sections/operational-section";

/**
 * Wave #86 — «ترکیب و ادغام منوها» (owner request: the menu had grown to 21
 * entries in 6 groups and the sub-items confused the user). The account hub
 * is ONE surface now: the editable settings (identity + product + AI status)
 * and the read-only operational profile view live together as tabs on
 * /settings. The old /profile route redirects here so no bookmark,
 * notification deep-link or test ever breaks. Each tab keeps its own
 * PageHeader, voice guide and real data — nothing is lost, the menu is just
 * calmer.
 */
const TABS = [
  { key: "settings", label: "تنظیمات", href: "/settings" },
  { key: "operational", label: "نمای عملیاتی", href: "/settings" },
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active = TABS.some((t) => t.key === tab) ? (tab as string) : TABS[0].key;
  return (
    <div className="space-y-6">
      <MergedTabs tabs={TABS} active={active} ariaLabel="بخش‌های تنظیمات" />
      {active === "operational" ? <OperationalSection /> : <SettingsMain />}
    </div>
  );
}
