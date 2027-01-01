
/*
============================================================================
Not Found Page
============================================================================

Purpose:
  Displays a user-friendly error page when a requested route cannot
  be found within the application.

Responsibilities:
  - Present the HTTP 404 not-found status visually.
  - Inform the user that the requested page could not be found.
  - Provide navigation back to the EvalSuite home route.

============================================================================
*/

import Link from "next/link";

/*
 * Renders the application's custom not-found page.
 *
 * Next.js uses this component when a route cannot be resolved
 * or when the application explicitly invokes notFound().
 */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      {/* Displays the not-found status code prominently. */}
      <p className="text-5xl font-semibold text-primary">404</p>

      {/* Provides a brief explanation that the requested page is unavailable. */}
      <p className="text-muted-foreground">We couldn&apos;t find that page.</p>

      {/* Provides navigation back to the application's root route. */}
      <Link href="/" className="text-sm font-medium text-primary underline">
        Back to EvalSuite
      </Link>
    </main>
  );
}
