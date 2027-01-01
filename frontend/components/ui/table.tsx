
/*
============================================================================
Table Components
============================================================================

Purpose:
  Provides reusable table components with consistent styling for displaying
  structured tabular data throughout the application.

Components:
  - Table: Wraps an HTML table in a horizontally scrollable container.
  - Th: Renders a styled table header cell.
  - Td: Renders a styled table data cell.

Responsibilities:
  - Applies shared Tailwind CSS styling.
  - Supports additional HTML table attributes.
  - Allows custom CSS classes to extend or override default styling.

============================================================================
*/

import * as React from "react";
import { cn } from "@/lib/utils";

/*
 * Renders a horizontally scrollable table inside a bordered, rounded
 * container with a card background.
 * Forwards standard HTML table attributes to the underlying table element.
 */
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className={cn("w-full text-sm", className)} {...props} />
    </div>
  );
}

/*
 * Renders a table header cell with consistent typography, spacing,
 * background, and border styling.
 * Forwards standard HTML table cell attributes to the th element.
 */
export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn("border-b bg-muted/60 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground", className)} {...props} />;
}

/*
 * Renders a table data cell with consistent spacing, vertical alignment,
 * and bottom border styling.
 * Forwards standard HTML table cell attributes to the td element.
 */
export function Td({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("border-b px-4 py-3 align-middle last:border-b-0", className)} {...props} />;
}
