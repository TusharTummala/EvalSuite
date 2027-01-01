
/*
============================================================================
Page Header Component
============================================================================

Purpose:
  Provides a consistent heading section for application pages.

Responsibilities:
  - Displays the page title.
  - Optionally displays a descriptive subtitle.
  - Optionally provides an area for page-specific actions.
  - Maintains consistent spacing and responsive alignment.

============================================================================
*/

/*
 * Renders a page heading with optional descriptive text and actions.
 *
 * The actions prop accepts any React-renderable content, allowing pages
 * to supply buttons or other contextual controls.
 */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        {/* Displays the primary heading of the current page. */}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {/* Displays optional supporting information beneath the title. */}
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {/* Renders optional page-specific actions alongside the heading. */}
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
