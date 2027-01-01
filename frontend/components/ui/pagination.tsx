
/*
============================================================================
Pagination Component
============================================================================

Purpose:
  Provides reusable pagination controls for navigating through paginated
  collections of data.

Responsibilities:
  - Calculates the total number of pages from the item count and page limit.
  - Displays the current page and total item count.
  - Provides previous-page and next-page navigation.
  - Disables navigation controls at the respective page boundaries.
  - Hides pagination when all items fit within a single page.

============================================================================
*/

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./button";

/*
 * Renders pagination information and navigation controls.
 * Calls onPage with the requested page number when a navigation button
 * is activated.
 * Returns null when the total item count does not exceed the page limit.
 */
export function Pagination({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (p: number) => void }) {
  // Calculates the total number of pages, with a minimum of one page.
  const pages = Math.max(1, Math.ceil(total / limit));

  // Omits pagination controls when all items fit within one page.
  if (total <= limit) return null;

  return (
    <div className="flex items-center justify-between pt-3 text-sm text-muted-foreground">
      <span>
        Page {page} of {pages} · {total} total
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="size-4" /> Prev
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          Next <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
