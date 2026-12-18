import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /profile (the read-only operational
 * profile view) merged into /settings as the «نمای عملیاتی» tab. The old
 * route redirects so no bookmark, notification deep-link or test ever
 * breaks.
 */
export default function ProfileRedirect() {
  redirect("/settings?tab=operational");
}
