import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import { DegradationNotice } from "@/components/shared/degradation-notice";
import { AppShell } from "@/components/shared/app-shell";

/**
 * Wave #63 hardening: this layout's session read is the unbounded DB touch
 * behind EVERY protected page. During the documented Turso degradation
 * windows it used to throw into a render path with no error boundary and the
 * runtime answered its bare English "Internal Server Error" (the
 * user-reported crash). Every failure shape of THIS await is genuinely
 * database/session unavailability (DbTimeoutError hang, connection refused,
 * DNS, reset), so all of them fail honest: the real DB_TIMEOUT wording with
 * a retry link and the locked attribution — always inside the SSR HTML,
 * never a misleading redirect to /login (that would pretend the session is
 * gone) and never a fabricated shell. The error is logged;
 * app/error.tsx remains the catch-all behind it.
 */
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let user: Awaited<ReturnType<typeof getSessionUser>> | null;
  try {
    user = await getSessionUser();
  } catch (error) {
    console.error("[dashboard-layout] session read unavailable:", error);
    return <DegradationNotice retryHref="/dashboard" />;
  }
  if (!user) redirect("/login");
  return <AppShell>{children}</AppShell>;
}
