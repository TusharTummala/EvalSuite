import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getServerUser } from "@/lib/server";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");
  if (user.role !== "student") redirect("/admin");
  return (
    <AppShell user={user} variant="student">
      {children}
    </AppShell>
  );
}
