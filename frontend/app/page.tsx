
/*
============================================================================
Application Home Page
============================================================================

Purpose:
  Acts as the application's root entry point and directs authenticated
  users to the appropriate dashboard.

Responsibilities:
  - Retrieve the current user using the server-side session resolver.
  - Redirect unauthenticated visitors to the login page.
  - Redirect administrators to the administration dashboard.
  - Redirect students to the student dashboard.

============================================================================
*/

import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/server";

/*
 * Resolves the current user on the server and performs role-based routing.
 *
 * Unauthenticated visitors are redirected to /login.
 * Authenticated administrators are redirected to /admin.
 * Other authenticated users are redirected to /student.
 *
 * Next.js redirect() terminates the current rendering flow by throwing
 * its internal redirect signal.
 */
export default async function Home() {
  // Retrieves the current authenticated user from the server-side session.
  const user = await getServerUser();

  // Redirects visitors without an authenticated user to the login page.
  if (!user) redirect("/login");

  // Routes authenticated users according to their assigned role.
  redirect(user.role === "admin" ? "/admin" : "/student");
}
