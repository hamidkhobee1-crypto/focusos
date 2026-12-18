import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /scoring merged into /ideas as the
 * «هوشمندی ایده‌ها» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function ScoringRedirect() {
  redirect("/ideas?tab=scoring");
}
