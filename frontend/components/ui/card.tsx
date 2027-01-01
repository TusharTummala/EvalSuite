
/*
============================================================================
Card Components
============================================================================

Purpose:
  Provides reusable card layout components for grouping and presenting
  related content throughout the application.

Components:
  - Card: Main container with border, background, and shadow styling.
  - CardHeader: Container for card headings and introductory content.
  - CardTitle: Heading element for the card title.
  - CardDescription: Supporting descriptive text.
  - CardContent: Container for the main card content.

Responsibilities:
  - Maintains consistent card layout and visual styling.
  - Supports custom CSS classes.
  - Forwards standard HTML attributes to the corresponding elements.
  - Allows components to be composed according to page requirements.

============================================================================
*/

import * as React from "react";
import { cn } from "@/lib/utils";

/*
 * Renders the main card container with rounded corners, a border,
 * background, and subtle shadow.
 * Supports custom classes and standard HTML div attributes.
 */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)} {...props} />;
}

/*
 * Renders the card header section as a vertically arranged container
 * with consistent spacing and padding.
 * Supports custom classes and standard HTML div attributes.
 */
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3", className)} {...props} />;
}

/*
 * Renders the card title using a third-level heading with consistent
 * font weight and letter spacing.
 * Supports custom classes and standard HTML heading attributes.
 */
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-base font-semibold tracking-tight", className)} {...props} />;
}

/*
 * Renders supporting text beneath or alongside the card title.
 * Uses muted typography and supports standard HTML paragraph attributes.
 */
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/*
 * Renders the main content section of the card with consistent padding.
 * Supports custom classes and standard HTML div attributes.
 */
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-2", className)} {...props} />;
}
