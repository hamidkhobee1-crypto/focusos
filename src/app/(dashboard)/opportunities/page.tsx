import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /opportunities merged into /finance as
 * the «فرصت‌های درآمدی» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function OpportunitiesRedirect() {
  redirect("/finance?tab=opportunities");
}
