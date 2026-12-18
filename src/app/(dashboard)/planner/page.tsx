import { redirect } from "next/navigation";

/**
 * Wave #86 — «ترکیب و ادغام منوها»: /planner merged into /tasks as the
 * «برنامهٔ امروز» tab. The old route redirects so no bookmark,
 * notification deep-link or test ever breaks.
 */
export default function PlannerRedirect() {
  redirect("/tasks?tab=plan");
}
