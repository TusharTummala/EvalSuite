import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm } from "@/components/question-bank/question-form";

export const metadata = { title: "New question" };

export default function NewQuestionPage() {
  return (
    <>
      <PageHeader title="New question" description="Add a question to the bank." />
      <QuestionForm />
    </>
  );
}
