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

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ["audit", page],
    queryFn: () => api<Page<AuditLog>>(`/admin/audit-logs${qs({ page, limit: 25 })}`),
    placeholderData: (p) => p,
  });
  return (
    <>
      <PageHeader title="Audit log" description="Important administrative activity." />
      {error && <ErrorState message={errorMessage(error)} />}
      {isLoading && <ListSkeleton />}
      {data && (
        <>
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
                  <Td className="whitespace-nowrap text-muted-foreground">{formatDateTime(l.created_at)}</Td>
                  <Td>{l.actor_name}</Td>
                  <Td className="font-mono text-xs">{l.action}</Td>
                  <Td className="text-muted-foreground">
                    {l.target_type} <span className="font-mono text-xs">{l.target_id.slice(0, 8)}</span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
