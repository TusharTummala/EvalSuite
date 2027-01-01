
/*
============================================================================
Subject and Category Query Hooks
============================================================================

Purpose:
  Provides React Query hooks for retrieving subjects and categories
  from the EvalSuite REST API.

Responsibilities:
  - Fetches the available subjects from the backend.
  - Fetches the available categories from the backend.
  - Uses React Query to manage request state and caching.
  - Exposes query results to client-side components.

API Endpoints:
  - GET /api/v1/subjects
  - GET /api/v1/categories

============================================================================
*/

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Category, Subject } from "@/types/api";

/*
============================================================================
Subject Query Hook
============================================================================
*/

// Retrieves the subject list using React Query.
// Uses the "subjects" query key for caching and cache invalidation.
export function useSubjects() {
  return useQuery({ queryKey: ["subjects"], queryFn: async () => (await api<{ items: Subject[] }>("/subjects")).items });
}

/*
============================================================================
Category Query Hook
============================================================================
*/

// Retrieves the category list using React Query.
// Uses the "categories" query key for caching and cache invalidation.
export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: async () => (await api<{ items: Category[] }>("/categories")).items });
}
