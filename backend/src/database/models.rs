//! Persistent data models (one struct per MongoDB collection).
//!
//! Every document carries a stable string `id` (UUID v4) that is independent of MongoDB's
//! internal `_id`. All timestamps are stored as epoch milliseconds (`i64`) so they sort and
//! serialise identically in BSON and JSON. The single exception is `Session::expires_at`,
//! which is a BSON date so that MongoDB's TTL index can expire sessions automatically.

use mongodb::bson::DateTime as BsonDateTime;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ---------------------------------------------------------------- users

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Student,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct User {
    pub id: String,
    pub name: String,
    pub email: String,
    pub password_hash: String,
    pub role: Role,
    pub active: bool,
    #[serde(default)]
    pub reset_token_hash: Option<String>,
    #[serde(default)]
    pub reset_expires_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}

/// A user as exposed through the API (never includes secrets).
#[derive(Serialize, Clone, Debug)]
pub struct UserPublic {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub active: bool,
    pub created_at: i64,
}

impl From<&User> for UserPublic {
    fn from(u: &User) -> Self {
        UserPublic {
            id: u.id.clone(),
            name: u.name.clone(),
            email: u.email.clone(),
            role: u.role,
            active: u.active,
            created_at: u.created_at,
        }
    }
}

// ------------------------------------------------- subjects & categories

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Subject {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Category {
    pub id: String,
    pub subject_id: String,
    pub name: String,
    pub created_at: i64,
}

// ------------------------------------------------------------ questions

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum QuestionKind {
    Mcq,
    TrueFalse,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Medium,
    Hard,
}

impl Difficulty {
    pub fn as_str(&self) -> &'static str {
        match self {
            Difficulty::Easy => "easy",
            Difficulty::Medium => "medium",
            Difficulty::Hard => "hard",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct QuestionOption {
    pub id: String,
    pub text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Question {
    pub id: String,
    pub kind: QuestionKind,
    pub text: String,
    pub options: Vec<QuestionOption>,
    pub correct_option_id: String,
    #[serde(default)]
    pub explanation: String,
    pub subject_id: String,
    #[serde(default)]
    pub category_id: Option<String>,
    pub difficulty: Difficulty,
    pub marks: f64,
    pub negative_marks: f64,
    pub archived: bool,
    #[serde(default)]
    pub usage_count: i64,
    pub created_by: String,
    pub created_at: i64,
    pub updated_at: i64,
}

// ---------------------------------------------------------- examinations

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExamStatus {
    Draft,
    Published,
    Archived,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ResultVisibility {
    /// Visible as soon as the attempt is submitted.
    Immediate,
    /// Visible once the examination window has closed.
    AfterEnd,
    /// Visible only after an admin releases the results.
    Manual,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EligibilityMode {
    All,
    Selected,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Eligibility {
    pub mode: EligibilityMode,
    #[serde(default)]
    pub student_ids: Vec<String>,
}

/// A frozen copy of a question as it appeared when the examination was published.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SnapshotQuestion {
    pub question_id: String,
    pub kind: QuestionKind,
    pub text: String,
    pub options: Vec<QuestionOption>,
    pub correct_option_id: String,
    #[serde(default)]
    pub explanation: String,
    pub subject_id: String,
    pub subject_name: String,
    pub difficulty: Difficulty,
    pub marks: f64,
    pub negative_marks: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Exam {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub instructions: String,
    pub status: ExamStatus,
    pub start_at: i64,
    pub end_at: i64,
    pub duration_minutes: i64,
    pub max_attempts: i64,
    pub pass_percentage: f64,
    pub eligibility: Eligibility,
    pub result_visibility: ResultVisibility,
    #[serde(default)]
    pub results_released: bool,
    pub shuffle_questions: bool,
    pub shuffle_options: bool,
    /// When set, every question in the paper is worth this many marks.
    #[serde(default)]
    pub marks_per_question: Option<f64>,
    /// Question selection while the exam is a draft.
    #[serde(default)]
    pub draft_question_ids: Vec<String>,
    /// Immutable paper, populated at publish time.
    #[serde(default)]
    pub snapshot: Vec<SnapshotQuestion>,
    #[serde(default)]
    pub total_marks: f64,
    #[serde(default)]
    pub published_at: Option<i64>,
    pub created_by: String,
    pub created_at: i64,
    pub updated_at: i64,
}

// -------------------------------------------------------------- attempts

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AttemptStatus {
    InProgress,
    Submitted,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AnswerState {
    #[serde(default)]
    pub selected_option_id: Option<String>,
    #[serde(default)]
    pub marked_for_review: bool,
    #[serde(default)]
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SubjectStat {
    pub subject_id: String,
    pub subject_name: String,
    pub correct: i64,
    pub incorrect: i64,
    pub unanswered: i64,
    pub marks_obtained: f64,
    pub marks_total: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Attempt {
    pub id: String,
    pub exam_id: String,
    pub student_id: String,
    pub attempt_no: i64,
    pub status: AttemptStatus,
    pub started_at: i64,
    pub deadline_at: i64,
    pub question_order: Vec<String>,
    pub option_orders: HashMap<String, Vec<String>>,
    #[serde(default)]
    pub answers: HashMap<String, AnswerState>,
    #[serde(default)]
    pub submitted_at: Option<i64>,
    /// `manual` or `timeout`.
    #[serde(default)]
    pub submit_reason: Option<String>,
    #[serde(default)]
    pub scored: bool,
    #[serde(default)]
    pub score: f64,
    #[serde(default)]
    pub total_marks: f64,
    #[serde(default)]
    pub correct: i64,
    #[serde(default)]
    pub incorrect: i64,
    #[serde(default)]
    pub unanswered: i64,
    #[serde(default)]
    pub percentage: f64,
    #[serde(default)]
    pub passed: bool,
    #[serde(default)]
    pub subject_stats: Vec<SubjectStat>,
    #[serde(default)]
    pub time_taken_secs: i64,
}

// -------------------------------------------------------------- sessions

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Session {
    /// SHA-256 of the cookie token (the raw token is never stored).
    pub id: String,
    pub user_id: String,
    pub created_at: i64,
    pub expires_at: BsonDateTime,
    #[serde(default)]
    pub user_agent: String,
}

// ------------------------------------------------------------ audit logs

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct AuditLog {
    pub id: String,
    pub actor_id: String,
    pub actor_name: String,
    pub action: String,
    pub target_type: String,
    pub target_id: String,
    #[serde(default)]
    pub meta: serde_json::Value,
    pub created_at: i64,
}
