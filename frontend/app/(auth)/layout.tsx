import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { getServerUser } from "@/lib/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (user) redirect(user.role === "admin" ? "/admin" : "/student");
  return (
    <main id="main" className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center text-xl">
          <Logo />
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
        <p className="mt-4 text-center text-xs text-muted-foreground">Prepare. Assess. Evaluate.</p>
      </div>
    </main>
  );
}
