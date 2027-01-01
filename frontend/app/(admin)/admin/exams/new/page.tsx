"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { ExamForm } from "@/components/examination/exam-form";

export default function NewExamPage() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader title="New examination" description="Set the schedule and rules, then build the paper." />
      <ExamForm
        submitLabel="Create and continue to paper"
        onSaved={(e) => {
          qc.invalidateQueries({ queryKey: ["exams"] });
          router.push(`/admin/exams/${e.id}?tab=paper`);
        }}
      />
    </>
  );
}
