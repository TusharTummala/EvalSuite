
/*
============================================================================
New Question Page
============================================================================

Purpose:
  Provides the administrator page for creating a new question in the
  question bank.

Responsibilities:
  - Set the page title metadata.
  - Display the new question page heading and description.
  - Render the reusable question creation form.

============================================================================
*/

import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm } from "@/components/question-bank/question-form";

// Defines the page title used by the application metadata.
export const metadata = { title: "New question" };

/*
 * Renders the new question creation page.
 *
 * Displays the page heading followed by the reusable QuestionForm component,
 * which handles the question creation interface.
 */
export default function NewQuestionPage() {
  return (
    <>
      {/* Identifies the page and describes its purpose. */}
      <PageHeader title="New question" description="Add a question to the bank." />

      {/* Renders the question creation form. */}
      <QuestionForm />
    </>
  );
}
