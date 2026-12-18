import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /pauses merged into /adaptive as the
 * «دفتر توقف‌ها» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function PausesRedirect() {
  redirect("/adaptive?tab=pauses");
}
