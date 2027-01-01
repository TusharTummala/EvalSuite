// Mirrors the JSON returned by the Rust API. Timestamps are epoch milliseconds.

export type Role = "admin" | "student";
export type Difficulty = "easy" | "medium" | "hard";
export type QuestionKind = "mcq" | "true_false";
export type ExamStatus = "draft" | "published" | "archived";
export type Phase = "draft" | "upcoming" | "open" | "closed" | "archived";
export type ResultVisibility = "immediate" | "after_end" | "manual";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  created_at: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface Subject {
  id: string;
  name: string;
  description: string;
}
export interface Category {
  id: string;
  subject_id: string;
  name: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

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

export interface Eligibility {
  mode: "all" | "selected";
  student_ids: string[];
}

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

export interface ViewQuestion {
  question_id: string;
  kind: QuestionKind;
  text: string;
  options: QuestionOption[];
  marks: number;
  negative_marks: number;
  subject_name: string;
}

export interface AnswerState {
  selected_option_id: string | null;
  marked_for_review: boolean;
  updated_at: number;
}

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

export interface SubjectStat {
  subject_id: string;
  subject_name: string;
  correct: number;
  incorrect: number;
  unanswered: number;
  marks_obtained: number;
  marks_total: number;
}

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

export interface StudentAnalytics {
  attempts_completed: number;
  average_percentage: number;
  best_percentage: number;
  pass_rate: number;
  total_time_secs: number;
  trend: { attempt_id: string; exam_title: string; percentage: number; passed: boolean; submitted_at: number }[];
  subjects: { subject_id: string; subject_name: string; correct: number; incorrect: number; unanswered: number; accuracy: number }[];
}

export interface AuditLog {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  created_at: number;
}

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
