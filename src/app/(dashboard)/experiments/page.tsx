import { redirect } from "next/navigation";

/**
 * Wave #90 — «ادغام ایده تا اجرا»: /experiments merged into /ideas as the
 * «اعتبارسنجی بازار» tab. The old route redirects — query params are
 * forwarded onto the tab URL (the «tab» key always comes from this stub),
 * so no bookmark, notification deep-link or test ever breaks.
 */
export default async function ExperimentsRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const incoming = await searchParams;
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === "string" && key !== "tab") qs.set(key, value);
  }
  const suffix = qs.toString();
  redirect(`/ideas?tab=experiments${suffix ? `&${suffix}` : ""}`);
}
