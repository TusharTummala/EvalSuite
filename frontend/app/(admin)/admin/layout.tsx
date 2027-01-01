import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getServerUser } from "@/lib/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/student");
  return (
    <AppShell user={user} variant="admin">
      {children}
    </AppShell>
  );
}
