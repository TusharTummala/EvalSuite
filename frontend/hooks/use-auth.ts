
/*
============================================================================
Current User Query Hook
============================================================================

Purpose:
  Provides the currently authenticated user's information through
  TanStack Query.

Responsibilities:
  - Fetches the current user from the authentication API.
  - Supports optional initial user data.
  - Caches the result using a dedicated query key.
  - Keeps the cached data fresh for the configured duration.

============================================================================
*/

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { User } from "@/types/api";

/*
 * Retrieves the currently authenticated user.
 * Uses optional initial data to initialize the query cache and considers
 * the cached result fresh for 60 seconds.
 */
export function useMe(initial?: User) {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await api<{ user: User }>("/auth/me")).user,
    initialData: initial,
    staleTime: 60_000,
  });
}
