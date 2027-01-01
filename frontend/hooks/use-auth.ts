"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { User } from "@/types/api";

export function useMe(initial?: User) {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => (await api<{ user: User }>("/auth/me")).user,
    initialData: initial,
    staleTime: 60_000,
  });
}
