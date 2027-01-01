
"use client";

/*
============================================================================
Application Providers
============================================================================

Purpose:
  Provides shared client-side services and application-wide UI
  infrastructure to the React component tree.

Responsibilities:
  - Create and maintain a React Query client.
  - Configure default query caching and refetch behavior.
  - Configure query retry conditions for API errors.
  - Provide the query client through QueryClientProvider.
  - Render the global toast notification container.

============================================================================
*/

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "sonner";
import { ApiError } from "@/lib/api";

/*
 * Initializes the application-wide client-side providers.
 *
 * Maintains a single QueryClient instance for the lifetime of this
 * Providers component instance and makes it available to descendants.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  /*
   * Creates the QueryClient lazily through useState.
   *
   * Query configuration:
   *   - staleTime: Queries remain fresh for 15 seconds.
   *   - refetchOnWindowFocus: Disables automatic refetching when
   *     the browser window regains focus.
   *   - retry: Retries eligible failed queries while the retry
   *     count is below two.
   *
   * Client errors with HTTP status codes from 400 through 499
   * are not retried when represented by ApiError instances.
   * Other errors are eligible for retries up to the configured limit.
   */
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
            retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
          },
        },
      }),
  );

  /*
   * Makes the configured QueryClient available to all descendant
   * components and renders the global toast notification interface.
   */
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}
