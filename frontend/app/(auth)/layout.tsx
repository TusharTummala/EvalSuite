
/*
============================================================================
Authentication Layout
============================================================================

Purpose:
  Defines the shared layout for authentication-related pages, such as
  login and registration.

Responsibilities:
  - Check whether a user is already authenticated.
  - Redirect authenticated administrators to the admin dashboard.
  - Redirect other authenticated users to the student dashboard.
  - Display the application logo and authentication content.
  - Provide consistent branding across authentication pages.
  - Define the main content landmark for accessibility.

============================================================================
*/

import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { getServerUser } from "@/lib/server";

/*
 * Performs server-side authentication checks before rendering
 * authentication pages.
 *
 * Authenticated users are redirected to their respective dashboards.
 * Unauthenticated visitors receive the shared authentication layout.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Retrieves the current authenticated user from the server-side session.
  const user = await getServerUser();

  // Redirects authenticated users away from authentication pages.
  if (user) redirect(user.role === "admin" ? "/admin" : "/student");

  return (
    /*
     * Provides the centered authentication page layout.
     * The main landmark is identified by "main" for accessibility
     * and compatibility with the application's skip-to-content link.
     */
    <main id="main" className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md">
        {/* Displays the application logo above the authentication content. */}
        <div className="mb-6 flex justify-center text-xl">
          <Logo />
        </div>

        {/* Renders the active authentication page inside a shared card. */}
        <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>

        {/* Displays the application's tagline below the authentication card. */}
        <p className="mt-4 text-center text-xs text-muted-foreground">Prepare. Assess. Evaluate.</p>
      </div>
    </main>
  );
}
