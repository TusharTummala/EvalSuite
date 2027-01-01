
/*
============================================================================
EvalSuite API Types
============================================================================

Purpose:
  Defines TypeScript representations of the JSON data returned by the
  EvalSuite Rust backend API.

Responsibilities:
  - Defines shared user roles, question types, and examination states.
  - Models users, subjects, categories, and question bank records.
  - Defines examination configuration and published question snapshots.
  - Models student examination attempts, answers, and results.
  - Defines leaderboard, analytics, audit log, and dashboard data.

Conventions:
  - Property names mirror the Rust API JSON field names.
  - Timestamps are represented as Unix epoch milliseconds.
  - Nullable fields explicitly use null in their type definitions.

============================================================================
*/

/*
============================================================================
Shared Enumerations and State Types
============================================================================
*/

// Available account roles.
export type Role = "admin" | "student";

// Supported question difficulty levels.
export type Difficulty = "easy" | "medium" | "hard";

// Supported question formats.
export type QuestionKind = "mcq" | "true_false";

// Administrative examination lifecycle states.
export type ExamStatus = "draft" | "published" | "archived";

// Examination phases derived from its lifecycle and schedule.
export type Phase = "draft" | "upcoming" | "open" | "closed" | "archived";

// Controls when examination results become visible to students.
export type ResultVisibility = "immediate" | "after_end" | "manual";

/*
============================================================================
User and Pagination Models
============================================================================
*/

// Represents a user account returned by the API.
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  created_at: number;
}

// Generic paginated API response.
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/*
============================================================================
Subject and Category Models
============================================================================
*/

// Represents a subject in the question bank.
export interface Subject {
  id: string;
  name: string;
  description: string;
}

// Represents a category belonging to a subject.
export interface Category {
  id: string;
  subject_id: string;
  name: string;
}

/*
============================================================================
Question Bank Models
============================================================================
*/

// Represents an individual answer option.
export interface QuestionOption {
  id: string;
  text: string;
}

// Represents a persisted question bank record.
export interface Question {
  id: string;
  kind: QuestionKind;
  text: string;
  options: QuestionOption[];
  correct_option_id: string;
  explanation: string;
  subject_id: string;
  category_id: string | null;
  difficulty: Difficulty;
  marks: number;
  negative_marks: number;
  archived: boolean;
  usage_count: number;
  created_at: number;
  updated_at: number;
}

// Represents the input payload for creating or updating a question.
// correct_index is used for MCQ input, while correct_answer is used
// for True/False input.
export interface QuestionInput {
  kind: QuestionKind;
  text: string;
  options: string[];
  correct_index?: number;
  correct_answer?: boolean;
  explanation: string;
  subject_id: string;
  category_id: string | null;
  difficulty: Difficulty;
  marks: number;
  negative_marks: number;
}

/*
============================================================================
Examination Models
============================================================================
*/

// Represents a question copied into an examination snapshot.
// The snapshot preserves the question content used by the examination.
export interface SnapshotQuestion {
  question_id: string;
  kind: QuestionKind;
  text: string;
  options: QuestionOption[];
  correct_option_id: string;
  explanation: string;
  subject_id: string;
  subject_name: string;
  difficulty: Difficulty;
  marks: number;
  negative_marks: number;
}

// Defines which students are eligible to take an examination.
// The mode determines whether all students or only listed students are eligible.
export interface Eligibility {
  mode: "all" | "selected";
  student_ids: string[];
}

// Represents the configuration supplied when creating or updating an exam.
export interface ExamInput {
  title: string;
  description: string;
  instructions: string;
  start_at: number;
  end_at: number;
  duration_minutes: number;
  max_attempts: number;
  pass_percentage: number;
  eligibility: Eligibility;
  result_visibility: ResultVisibility;
  shuffle_questions: boolean;
  shuffle_options: boolean;
}

// Represents a complete examination record, including its configuration,
// lifecycle state, question snapshot, and publication metadata.
export interface Exam extends ExamInput {
  id: string;
  status: ExamStatus;
  results_released: boolean;
  marks_per_question: number | null;
  draft_question_ids: string[];
  snapshot: SnapshotQuestion[];
  total_marks: number;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

// Represents a compact examination record used in administrative listings.
export interface ExamSummary {
  id: string;
  title: string;
  status: ExamStatus;
  phase: Phase;
  start_at: number;
  end_at: number;
  duration_minutes: number;
  question_count: number;
  total_marks: number;
  max_attempts: number;
  attempts_count: number;
  result_visibility: ResultVisibility;
  results_released: boolean;
  published_at: number | null;
  created_at: number;
}

// Represents an examination as presented in a student's available exam list.
// Includes eligibility-related attempt information and the student's best result.
export interface StudentExamItem {
  id: string;
  title: string;
  description: string;
  start_at: number;
  end_at: number;
  duration_minutes: number;
  question_count: number;
  total_marks: number;
  pass_percentage: number;
  max_attempts: number;
  attempts_used: number;
  phase: Phase;
  active_attempt_id: string | null;
  can_start: boolean;
  subjects: string[];
  best_percentage: number | null;
}

/*
============================================================================
Examination Attempt Models
============================================================================
*/

// Represents a question exposed to a student during an active attempt.
// Contains no answer-key or explanation fields.
export interface ViewQuestion {
  question_id: string;
  kind: QuestionKind;
  text: string;
  options: QuestionOption[];
  marks: number;
  negative_marks: number;
  subject_name: string;
}

// Represents the student's saved state for one question.
export interface AnswerState {
  selected_option_id: string | null;
  marked_for_review: boolean;
  updated_at: number;
}

// Represents the active examination attempt returned to the student.
// Includes server timing information, questions, and saved answers.
export interface AttemptView {
  id: string;
  exam_id: string;
  exam_title: string;
  instructions: string;
  attempt_no: number;
  started_at: number;
  deadline_at: number;
  server_time: number;
  questions: ViewQuestion[];
  answers: Record<string, AnswerState>;
}

/*
============================================================================
Scoring and Result Models
============================================================================
*/

// Represents a student's performance breakdown for one subject.
export interface SubjectStat {
  subject_id: string;
  subject_name: string;
  correct: number;
  incorrect: number;
  unanswered: number;
  marks_obtained: number;
  marks_total: number;
}

// Represents the evaluation details for an individual question.
export interface ReviewItem {
  question_id: string;
  text: string;
  kind: QuestionKind;
  options: QuestionOption[];
  selected_option_id: string | null;
  correct_option_id: string;
  explanation: string;
  outcome: "correct" | "incorrect" | "unanswered";
  marks_awarded: number;
  marks: number;
  subject_name: string;
  marked_for_review: boolean;
}

// Represents the result of an examination attempt.
// Summary and review may be null when results are not available.
export interface ResultView {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  attempt_no: number;
  started_at: number;
  submitted_at: number | null;
  submit_reason: string | null;
  time_taken_secs: number;
  visible: boolean;
  message: string | null;
  summary: {
    score: number;
    total_marks: number;
    percentage: number;
    passed: boolean;
    pass_percentage: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    subject_stats: SubjectStat[];
  } | null;
  review: ReviewItem[] | null;
}

/*
============================================================================
Student History and Leaderboard Models
============================================================================
*/

// Represents one examination attempt in a student's history.
export interface HistoryItem {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  attempt_no: number;
  status: "in_progress" | "submitted";
  started_at: number;
  submitted_at: number | null;
  result_visible: boolean;
  score: number | null;
  total_marks: number | null;
  percentage: number | null;
  passed: boolean | null;
}

// Represents one student's entry in an examination leaderboard.
export interface LeaderRow {
  rank: number;
  student_id: string;
  name: string;
  attempt_no: number;
  score: number;
  total_marks: number;
  percentage: number;
  passed: boolean;
  time_taken_secs: number;
}

// Represents an individual student result in an administrative result listing.
export interface ResultRow {
  attempt_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  attempt_no: number;
  score: number;
  total_marks: number;
  percentage: number;
  passed: boolean;
  correct: number;
  incorrect: number;
  unanswered: number;
  time_taken_secs: number;
  submitted_at: number | null;
  submit_reason: string | null;
}

/*
============================================================================
Analytics Models
============================================================================
*/

// Represents aggregate performance analytics for an examination.
// Includes attempt statistics, score distribution, and question-level accuracy.
export interface ExamAnalytics {
  attempts: number;
  students: number;
  average_percentage: number;
  highest_percentage: number;
  lowest_percentage: number;
  pass_rate: number;
  average_time_secs: number;
  distribution: { range: string; count: number }[];
  questions: {
    question_id: string;
    text: string;
    difficulty: Difficulty;
    correct: number;
    incorrect: number;
    unanswered: number;
    accuracy: number;
  }[];
}

// Represents aggregate performance analytics for an individual student.
// Includes completion statistics, performance trends, and subject-level accuracy.
export interface StudentAnalytics {
  attempts_completed: number;
  average_percentage: number;
  best_percentage: number;
  pass_rate: number;
  total_time_secs: number;
  trend: { attempt_id: string; exam_title: string; percentage: number; passed: boolean; submitted_at: number }[];
  subjects: { subject_id: string; subject_name: string; correct: number; incorrect: number; unanswered: number; accuracy: number }[];
}

/*
============================================================================
Audit and Dashboard Models
============================================================================
*/

// Represents an administrative activity record.
export interface AuditLog {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  created_at: number;
}

// Represents aggregate statistics and recent activity for the dashboard.
export interface Dashboard {
  students: number;
  questions: number;
  exams_draft: number;
  exams_published: number;
  exams_archived: number;
  attempts: number;
  recent_attempts: {
    attempt_id: string;
    exam_id: string;
    exam_title: string;
    student_name: string;
    percentage: number;
    passed: boolean;
    submitted_at: number | null;
  }[];
}
