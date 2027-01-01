
/*
============================================================================
Root Application Layout
============================================================================

Purpose:
  Defines the shared HTML document structure and global configuration
  for all routes in the EvalSuite application.

Responsibilities:
  - Configure application-wide page metadata.
  - Define responsive viewport settings.
  - Load the global stylesheet.
  - Provide the shared application-level React providers.
  - Establish the document language and base body styling.
  - Provide keyboard-accessible skip navigation to the main content.

============================================================================
*/

import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

/*
 * Defines application-wide metadata used by Next.js.
 *
 * The default title is used when a route does not provide its own title.
 * Route-specific titles are combined with the EvalSuite suffix through
 * the configured title template.
 */
export const metadata: Metadata = {
  title: { default: "EvalSuite", template: "%s · EvalSuite" },
  description: "Examination management: question banks, exams, assessments and results.",
};

/*
 * Configures the browser viewport for responsive rendering.
 *
 * Uses the device width as the layout viewport width and an initial
 * zoom level of 1.
 */
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

/*
 * Renders the shared root HTML layout for the application.
 *
 * Wraps route content with the application providers so descendant
 * components can access shared client-side services and notifications.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        {/* Provides keyboard users with a direct link to the main content. */}
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>

        {/* Makes shared application providers available to all route content. */}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
