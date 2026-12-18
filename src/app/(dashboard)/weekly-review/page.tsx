import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /weekly-review merged into /reports as
 * the «بازنگری هفتگی» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function WeeklyReviewRedirect() {
  redirect("/reports?tab=weekly");
}
