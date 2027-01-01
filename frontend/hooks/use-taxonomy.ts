"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Category, Subject } from "@/types/api";

export function useSubjects() {
  return useQuery({ queryKey: ["subjects"], queryFn: async () => (await api<{ items: Subject[] }>("/subjects")).items });
}

export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: async () => (await api<{ items: Category[] }>("/categories")).items });
}
