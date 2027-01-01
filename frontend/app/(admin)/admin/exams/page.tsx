"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileText, Plus } from "lucide-react";
import { PhaseBadge } from "@/components/examination/phase-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { Table, Td, Th } from "@/components/ui/table";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { ExamSummary, Page } from "@/types/api";

export default function ExamsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["exams", status, page],
    queryFn: () => api<Page<ExamSummary>>(`/admin/exams${qs({ status, page, limit: 15 })}`),
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Examinations"
        description="Create, schedule and review examinations."
        actions={
          <Button asChild>
            <Link href="/admin/exams/new">
              <Plus className="size-4" /> New examination
            </Link>
          </Button>
        }
      />
      <div className="mb-4">
        <Select
          aria-label="Filter by status"
          className="w-48"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All examinations</option>
          <option value="draft">Drafts</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </Select>
      </div>
      {error && <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />}
      {isLoading ? (
        <ListSkeleton />
      ) : data && data.items.length === 0 ? (
        <EmptyState icon={<FileText className="size-8" />} title="No examinations yet">
          Create your first examination, choose its questions and publish it.
        </EmptyState>
      ) : (
        data && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Title</Th>
                  <Th>Status</Th>
                  <Th>Window</Th>
                  <Th>Paper</Th>
                  <Th>Attempts</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <Td className="font-medium">
                      <Link href={`/admin/exams/${e.id}`} className="hover:text-primary hover:underline">
                        {e.title}
                      </Link>
                    </Td>
                    <Td>
                      <PhaseBadge phase={e.phase} />
                    </Td>
                    <Td className="text-xs text-muted-foreground">
                      {formatDateTime(e.start_at)}
                      <br />→ {formatDateTime(e.end_at)}
                    </Td>
                    <Td className="text-sm">
                      {e.question_count} Q{e.total_marks > 0 && <span className="text-muted-foreground"> · {formatNumber(e.total_marks)} marks</span>}
                      <span className="block text-xs text-muted-foreground">{e.duration_minutes} min</span>
                    </Td>
                    <Td className="tabular-nums">{e.attempts_count}</Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        {e.status !== "draft" && (
                          <Button variant="ghost" size="sm" asChild>
                            <Link href={`/admin/exams/${e.id}/results`}>
                              <BarChart3 className="size-4" /> Results
                            </Link>
                          </Button>
                        )}
                        <Button variant="secondary" size="sm" asChild>
                          <Link href={`/admin/exams/${e.id}`}>Manage</Link>
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
          </>
        )
      )}
    </>
  );
}
