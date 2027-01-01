
/*
============================================================================
Audit Log Management
============================================================================

Purpose:
  Provides administrators with a paginated view of recorded administrative
  activity.

Responsibilities:
  - Retrieve audit log entries from the administration API.
  - Display activity timestamps and actor names.
  - Display recorded action types and target information.
  - Format timestamps for readability.
  - Display shortened target identifiers.
  - Support pagination through audit log records.
  - Retain previous query data while changing pages.
  - Display loading and API error states.

============================================================================
*/

"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { AuditLog, Page } from "@/types/api";

/*
 * Renders the administrator audit log page.
 *
 * Retrieves paginated audit records and displays the recorded timestamp,
 * actor, action, and target information.
 */
export default function AuditPage() {
  // Tracks the current page of audit log results.
  const [page, setPage] = useState(1);

  /*
   * Retrieves a paginated collection of audit log entries.
   *
   * Uses the current page as part of the query key and retains previous
   * query data while another page is being retrieved.
   */
  const { data, isLoading, error } = useQuery({
    queryKey: ["audit", page],
    queryFn: () => api<Page<AuditLog>>(`/admin/audit-logs${qs({ page, limit: 25 })}`),
    placeholderData: (p) => p,
  });

  return (
    <>
      {/* Displays the audit log page heading and description. */}
      <PageHeader title="Audit log" description="Important administrative activity." />

      {/* Displays an error when audit log retrieval fails. */}
      {error && <ErrorState message={errorMessage(error)} />}

      {/* Displays a loading placeholder while the initial query is loading. */}
      {isLoading && <ListSkeleton />}

      {/* Renders the audit records and pagination when data is available. */}
      {data && (
        <>
          {/* Displays recorded administrative activity in tabular form. */}
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>Action</Th>
                <Th>Target</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((l) => (
                <tr key={l.id}>
                  {/* Displays the formatted timestamp of the recorded activity. */}
                  <Td className="whitespace-nowrap text-muted-foreground">{formatDateTime(l.created_at)}</Td>

                  {/* Displays the name of the actor associated with the activity. */}
                  <Td>{l.actor_name}</Td>

                  {/* Displays the recorded action identifier. */}
                  <Td className="font-mono text-xs">{l.action}</Td>

                  {/* Displays the target type and first eight characters of its identifier. */}
                  <Td className="text-muted-foreground">
                    {l.target_type} <span className="font-mono text-xs">{l.target_id.slice(0, 8)}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>

          {/* Provides navigation through the paginated audit log records. */}
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
