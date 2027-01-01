
/*
============================================================================
CSS Class Name Utility
============================================================================

Purpose:
  Provides a shared utility for composing and merging CSS class names.

Responsibilities:
  - Accepts class values supported by clsx.
  - Combines conditional and static class names.
  - Uses tailwind-merge to resolve conflicting Tailwind CSS utilities.

============================================================================
*/

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Combines the supplied class values and removes conflicting Tailwind
// CSS utility classes while preserving the resulting class-name string.
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
