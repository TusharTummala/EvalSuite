
/*
============================================================================
Persistent Database Models
============================================================================

Purpose:
  Defines the data structures serialized to and deserialized from MongoDB.

Responsibilities:
  - Defines user accounts and public user representations.
  - Models subjects, categories, and questions.
  - Defines examination configuration and published question snapshots.
  - Models student attempts, answers, and scoring statistics.
  - Defines authentication sessions and administrative audit records.

Data Conventions:
  - Every document carries a stable string ID independent of MongoDB's internal _id.
  - Document IDs are generated using UUID version 4.
  - Timestamps are stored as Unix epoch milliseconds (i64), except session
    expiration timestamps, which use BSON DateTime for MongoDB TTL indexing.
  - Serde attributes define serialization names and backward-compatible defaults.

============================================================================
*/

use mongodb::bson::DateTime as BsonDateTime;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/*
============================================================================
Users
============================================================================
*/

// Defines the roles supported by the application.
// Serialized as lowercase strings.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Student,
}

// Stores an application's user account and authentication information.
// Password hashes and password-reset fields are internal and must not be
// exposed directly through public API responses.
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

// Represents the user information safe to expose through the API.
// Deliberately excludes password hashes and password-reset credentials.
#[derive(Serialize, Clone, Debug)]
pub struct UserPublic {
    pub id: String,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub active: bool,
    pub created_at: i64,
}

// Converts an internal user record into its public representation.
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

/*
============================================================================
Subjects and Categories
============================================================================
*/

// Represents a subject that groups related examination questions.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Subject {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub created_at: i64,
}

// Represents a category used to organize questions within a subject.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Category {
    pub id: String,
    pub subject_id: String,
    pub name: String,
    pub created_at: i64,
}

/*
============================================================================
Questions
============================================================================
*/

// Defines the supported question formats.
// Serialized using snake_case names.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum QuestionKind {
    Mcq,
    TrueFalse,
}

// Defines the difficulty levels available for questions.
// Serialized as lowercase strings.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Difficulty {
    Easy,
    Medium,
    Hard,
}

impl Difficulty {
    // Returns the lowercase string representation of the difficulty level.
    pub fn as_str(&self) -> &'static str {
        match self {
            Difficulty::Easy => "easy",
            Difficulty::Medium => "medium",
            Difficulty::Hard => "hard",
        }
    }
}

// Represents an individual answer option belonging to a question.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct QuestionOption {
    pub id: String,
    pub text: String,
}

// Stores a question, its answer options, scoring configuration,
// classification, and associated metadata.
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

/*
============================================================================
Examinations
============================================================================
*/

// Represents the lifecycle state of an examination.
// Serialized using snake_case names.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExamStatus {
    Draft,
    Published,
    Archived,
}

// Defines when students are allowed to view examination results.
// Serialized using snake_case names.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ResultVisibility {
    // Results become visible as soon as the attempt is submitted.
    Immediate,
    // Results become visible after the examination window has closed.
    AfterEnd,
    // Results remain hidden until an administrator releases them.
    Manual,
}

// Defines how students are selected for examination eligibility.
// Serialized using snake_case names.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EligibilityMode {
    All,
    Selected,
}

// Stores the student eligibility configuration for an examination.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Eligibility {
    pub mode: EligibilityMode,
    #[serde(default)]
    pub student_ids: Vec<String>,
}

// Stores a frozen copy of a question as it appeared when the examination
// was published. Preserves the published question content and answer key
// independently of subsequent changes to the original question.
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

// Stores examination configuration, scheduling, eligibility,
// published question snapshots, and result visibility settings.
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
    // When configured, assigns the same marks value to every question.
    #[serde(default)]
    pub marks_per_question: Option<f64>,
    // Stores the selected question IDs while the examination is a draft.
    #[serde(default)]
    pub draft_question_ids: Vec<String>,
    // Stores the immutable question paper populated during publication.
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

/*
============================================================================
Examination Attempts
============================================================================
*/

// Represents the current lifecycle state of a student examination attempt.
// Serialized using snake_case names.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AttemptStatus {
    InProgress,
    Submitted,
}

// Stores a student's answer state for an individual question.
// Includes the selected option, review flag, and last update timestamp.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AnswerState {
    #[serde(default)]
    pub selected_option_id: Option<String>,
    #[serde(default)]
    pub marked_for_review: bool,
    #[serde(default)]
    pub updated_at: i64,
}

// Stores examination performance statistics for an individual subject.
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

// Stores a student's examination attempt, including timing, question order,
// submitted answers, scoring results, and subject-level performance data.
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
    // Identifies whether submission was manual or triggered by timeout.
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

/*
============================================================================
Authentication Sessions
============================================================================
*/

// Represents a server-side authentication session.
// The document ID contains the SHA-256 hash of the cookie token;
// the raw session token is never stored in this document.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Session {
    pub id: String,
    pub user_id: String,
    pub created_at: i64,
    pub expires_at: BsonDateTime,
    #[serde(default)]
    pub user_agent: String,
}

/*
============================================================================
Administrative Audit Logs
============================================================================
*/

// Records an administrative action for auditing and activity tracking.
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
