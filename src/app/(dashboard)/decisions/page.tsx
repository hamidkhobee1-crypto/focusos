import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /decisions merged into /risks as the
 * «تاریخچه تصمیم‌ها» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function DecisionsRedirect() {
  redirect("/risks?tab=decisions");
}
