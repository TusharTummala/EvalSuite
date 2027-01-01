"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm } from "@/components/question-bank/question-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, errorMessage } from "@/lib/api";
import type { ExamStatus, Question } from "@/types/api";

export default function EditQuestionPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isLoading } = useQuery({
    queryKey: ["question", id],
    queryFn: () => api<{ question: Question; used_in: { id: string; title: string; status: ExamStatus }[] }>(`/admin/questions/${id}`),
  });

  return (
    <>
      <PageHeader title="Edit question" description="Changes apply to future examinations only; published papers keep their snapshot." />
      {error && <ErrorState message={errorMessage(error)} />}
      {isLoading && <Skeleton className="h-96" />}
      {data && (
        <>
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-muted-foreground">
                Included in {data.question.usage_count} published examination(s).
                {data.question.archived && <Badge className="ml-2">Archived</Badge>}
              </p>
              {data.used_in.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {data.used_in.map((e) => (
                    <li key={e.id}>
                      <Link className="text-primary hover:underline" href={`/admin/exams/${e.id}`}>
                        {e.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <QuestionForm question={data.question} />
        </>
      )}
    </>
  );
}
