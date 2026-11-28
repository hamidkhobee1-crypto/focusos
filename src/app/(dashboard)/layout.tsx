import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import { AppShell } from "@/components/shared/app-shell";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return <AppShell>{children}</AppShell>;
}
