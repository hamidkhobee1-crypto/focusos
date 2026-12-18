import { redirect } from "next/navigation";

/**
 * Wave #90 — «ادغام ایده تا اجرا»: /focus merged into /tasks as the
 * «تمرکز» tab. The old route redirects — query params (e.g. the
 * ?taskId=… from the old «شروع تمرکز» deep links) are forwarded onto the
 * tab URL, so no bookmark, notification deep-link or test ever breaks.
 */
export default async function FocusRedirect({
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
  redirect(`/tasks?tab=focus${suffix ? `&${suffix}` : ""}`);
}
