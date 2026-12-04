import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import AuthLayout from "./(auth)/layout";
import LoginPage from "./(auth)/login/page";

/**
 * Root: signed-in users go straight to the dashboard; guests see the login
 * experience rendered in place (no redirect hop — the URL stays "/"), which
 * also keeps the sandbox preview gate happy (GET / must answer 200).
 */
export default async function RootPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  return (
    <AuthLayout>
      <LoginPage />
    </AuthLayout>
  );
}
