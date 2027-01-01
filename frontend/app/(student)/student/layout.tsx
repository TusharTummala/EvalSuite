
/*
============================================================================
Student Layout
============================================================================

Purpose:
  Defines the shared layout and access control for authenticated
  student-facing application routes.

Responsibilities:
  - Retrieve the current authenticated user on the server.
  - Redirect unauthenticated visitors to the login page.
  - Restrict student routes to users with the student role.
  - Redirect users with other roles to the administration dashboard.
  - Render authorized content inside the student application shell.

============================================================================
*/

import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getServerUser } from "@/lib/server";

/*
 * Performs server-side authentication and role-based authorization
 * before rendering the student application layout.
 *
 * Unauthenticated users are redirected to /login.
 * Authenticated users who are not students are redirected to /admin.
 * Authorized students receive the shared student navigation and layout.
 */
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  // Retrieves the authenticated user using the server-side session resolver.
  const user = await getServerUser();

  // Requires an authenticated session before accessing student routes.
  if (!user) redirect("/login");

  // Prevents users with non-student roles from accessing student routes.
  if (user.role !== "student") redirect("/admin");

  /*
   * Renders the student application shell around the requested page.
   *
   * Passes the authenticated user and student variant to AppShell
   * so it can render the appropriate navigation and account interface.
   */
  return (
    <AppShell user={user} variant="student">
      {children}
    </AppShell>
  );
}
