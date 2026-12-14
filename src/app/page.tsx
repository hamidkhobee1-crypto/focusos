import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import { DegradationNotice } from "@/components/shared/degradation-notice";
import AuthLayout from "./(auth)/layout";
import LoginPage from "./(auth)/login/page";

/**
 * Root: signed-in users go straight to the dashboard; guests see the login
 * experience rendered in place (no redirect hop — the URL stays "/"), which
 * also keeps the sandbox preview gate happy (GET / must answer 200).
 *
 * Wave #63 hardening: the session read is the FIRST database touch of every
 * visit. During the documented Turso degradation windows it used to throw
 * into a render path with no error boundary, and the runtime answered its
 * bare English "Internal Server Error" (the user-reported crash). Every
 * failure shape of THIS await is genuinely database/session unavailability
 * (DbTimeoutError hang, connection refused, DNS, reset — the session HMAC
 * verify is pure in-process crypto), so all of them fail honest: the real
 * DB_TIMEOUT wording, a retry link, zero fabricated state — always inside
 * the SSR HTML, never dependent on client-side hydration. The error is
 * logged for debuggability; app/error.tsx remains the catch-all behind it.
 */
export default async function RootPage() {
  let user: Awaited<ReturnType<typeof getSessionUser>> | null;
  try {
    user = await getSessionUser();
  } catch (error) {
    console.error("[root-page] session read unavailable:", error);
    return <DegradationNotice retryHref="/" />;
  }
  if (user) redirect("/dashboard");
  return (
    <AuthLayout>
      <LoginPage />
    </AuthLayout>
  );
}
