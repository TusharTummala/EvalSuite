
/*
============================================================================
Administrator Layout
============================================================================

Purpose:
  Defines the shared server-side layout and access control for
  administrator pages.

Responsibilities:
  - Retrieve the currently authenticated user.
  - Redirect unauthenticated users to the login page.
  - Restrict administrator routes to users with the admin role.
  - Redirect authenticated non-administrators to the student dashboard.
  - Render authorized pages inside the administrator application shell.

============================================================================
*/

import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getServerUser } from "@/lib/server";

/*
 * Performs server-side authentication and role authorization
 * before rendering administrator pages.
 *
 * Only authenticated users with the admin role can access
 * the administrator application shell.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Retrieves the current authenticated user from the server-side session.
  const user = await getServerUser();

  // Redirects unauthenticated visitors to the login page.
  if (!user) redirect("/login");

  // Prevents non-administrator users from accessing admin routes.
  if (user.role !== "admin") redirect("/student");

  // Renders authorized administrator pages within the shared application shell.
  return (
    <AppShell user={user} variant="admin">
      {children}
    </AppShell>
  );
}
