
/*
============================================================================
Student Examination Layout
============================================================================

Purpose:
  Defines the shared layout-level access control for examination routes.

Responsibilities:
  - Set the metadata title for examination pages.
  - Retrieve the authenticated user on the server.
  - Redirect unauthenticated visitors to the login page.
  - Restrict examination routes to users with the student role.
  - Redirect users with other roles to the administration dashboard.
  - Render authorized examination route content.

============================================================================
*/

import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/server";

/*
 * Defines the metadata title inherited by examination routes unless
 * overridden by more specific route metadata.
 */
export const metadata = { title: "Examination" };

/*
 * Performs server-side authentication and role-based access control
 * for the examination route segment.
 *
 * Unauthenticated users are redirected to /login.
 * Authenticated users who are not students are redirected to /admin.
 * Authorized students receive the requested route content.
 */
export default async function ExamLayout({ children }: { children: React.ReactNode }) {
  // Retrieves the current user using the server-side session resolver.
  const user = await getServerUser();

  // Requires an authenticated user before rendering examination content.
  if (!user) redirect("/login");

  // Restricts this route segment to users with the student role.
  if (user.role !== "student") redirect("/admin");

  // Renders the authorized examination content without an additional wrapper.
  return <>{children}</>;
}
