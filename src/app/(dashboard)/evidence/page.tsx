import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /evidence merged into /risks as the
 * «اسناد و شواهد» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function EvidenceRedirect() {
  redirect("/risks?tab=evidence");
}
