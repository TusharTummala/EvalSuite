"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { HistoryItem } from "@/types/api";

export default function HistoryPage() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["student-history"], queryFn: async () => (await api<{ items: HistoryItem[] }>("/student/attempts")).items });
  return (
    <>
      <PageHeader title="History" description="Every attempt you have made." />
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading && <ListSkeleton />}
      {data && data.length === 0 && <EmptyState icon={<History className="size-8" />} title="No attempts yet">Attempts you start will be listed here.</EmptyState>}
      {data && data.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Examination</Th>
              <Th>Attempt</Th>
              <Th>Started</Th>
              <Th>Score</Th>
              <Th>Result</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data.map((h) => (
              <tr key={h.attempt_id}>
                <Td className="font-medium">{h.exam_title}</Td>
                <Td>#{h.attempt_no}</Td>
                <Td className="text-muted-foreground">{formatDateTime(h.started_at)}</Td>
                <Td className="tabular-nums">
                  {h.status === "in_progress" ? "—" : h.result_visible ? `${formatNumber(h.score ?? 0)} / ${formatNumber(h.total_marks ?? 0)} (${h.percentage}%)` : <span className="text-muted-foreground">Pending release</span>}
                </Td>
                <Td>
                  {h.status === "in_progress" ? <Badge tone="warning">In progress</Badge> : h.result_visible ? <Badge tone={h.passed ? "success" : "danger"}>{h.passed ? "Pass" : "Fail"}</Badge> : <Badge>Submitted</Badge>}
                </Td>
                <Td className="text-right">
                  {h.status === "in_progress" ? (
                    <Link className="text-primary hover:underline" href={`/exam/${h.attempt_id}`}>Resume</Link>
                  ) : (
                    <Link className="text-primary hover:underline" href={`/student/results/${h.attempt_id}`}>View</Link>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
