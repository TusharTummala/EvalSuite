
/*
============================================================================
MongoDB Database Layer
============================================================================

Purpose:
  Manages MongoDB connectivity, typed collection handles, database utilities,
  and index definitions required by EvalSuite.

Responsibilities:
  - Defines typed handles for application collections.
  - Establishes and verifies MongoDB connections.
  - Generates unique document identifiers and timestamps.
  - Provides cursor collection and regular-expression utilities.
  - Creates indexes required for efficient queries and data integrity.
  - Provides database cleanup functionality for integration tests.

Architecture:
  Repository modules (*/repository.rs) are responsible for accessing
  collections directly. Other application modules should use repository
  functions instead of querying MongoDB collections themselves.

============================================================================
*/

pub mod models;

use crate::config::Config;
use crate::errors::{AppError, AppResult};
use futures::TryStreamExt;
use models::*;
use mongodb::{
    bson::{doc, Document},
    options::IndexOptions,
    Client, Collection, Cursor, IndexModel,
};
use serde::de::DeserializeOwned;
use std::time::Duration;

// Provides typed MongoDB collection handles used by repository modules.
#[derive(Clone)]
pub struct Db {
    pub users: Collection<User>,
    pub subjects: Collection<Subject>,
    pub categories: Collection<Category>,
    pub questions: Collection<Question>,
    pub examinations: Collection<Exam>,
    pub attempts: Collection<Attempt>,
    pub sessions: Collection<Session>,
    pub audit_logs: Collection<AuditLog>,
}

// Generates a globally unique identifier using a UUID version 4 value.
pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

// Returns the current UTC timestamp in Unix milliseconds.
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

// Consumes a MongoDB cursor and collects all returned documents into a vector.
// Propagates database or deserialization errors through AppResult.
pub async fn collect<T>(cursor: Cursor<T>) -> AppResult<Vec<T>>
where
    T: DeserializeOwned + Unpin + Send + Sync,
{
    Ok(cursor.try_collect().await?)
}

// Escapes regular-expression metacharacters in user-provided text
// before incorporating the text into a MongoDB regex pattern.
pub fn regex_escape(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 4);
    for c in input.chars() {
        if "\\.+*?()|[]{}^$-#&~".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

// Builds a case-insensitive MongoDB regex filter fragment.
// Matches documents containing the supplied input within the target field.
pub fn contains_ci(input: &str) -> Document {
    doc! { "$regex": regex_escape(input), "$options": "i" }
}

impl Db {
    // Establishes a MongoDB connection using the supplied runtime configuration.
    // Verifies database connectivity with a ping before returning typed collection handles.
    pub async fn connect(cfg: &Config) -> AppResult<Db> {
        let mut opts = mongodb::options::ClientOptions::parse(&cfg.mongo_uri)
            .await
            .map_err(|e| AppError::Internal(format!("invalid MONGODB_URI: {e}")))?;
        opts.app_name = Some("evalsuite".into());
        opts.server_selection_timeout = Some(Duration::from_secs(10));
        let client = Client::with_options(opts)?;
        let database = client.database(&cfg.mongo_db);
        // Fail fast if the database is unreachable.
        database.run_command(doc! { "ping": 1 }).await?;
        Ok(Db {
            users: database.collection("users"),
            subjects: database.collection("subjects"),
            categories: database.collection("categories"),
            questions: database.collection("questions"),
            examinations: database.collection("examinations"),
            attempts: database.collection("attempts"),
            sessions: database.collection("sessions"),
            audit_logs: database.collection("audit_logs"),
        })
    }

    // Drops the entire MongoDB database associated with these collection handles.
    // Intended exclusively for integration-test cleanup.
    pub async fn drop_database(&self) -> AppResult<()> {
        let name = self.users.namespace().db;
        self.users.client().database(&name).drop().await?;
        Ok(())
    }

    // Creates all indexes required by application queries and data-integrity rules.
    // Index creation is idempotent when the existing index definitions match.
    pub async fn ensure_indexes(&self) -> AppResult<()> {
        // Constructs an index with the specified key pattern and uniqueness setting.
        fn idx(keys: Document, unique: bool) -> IndexModel {
            IndexModel::builder()
                .keys(keys)
                .options(IndexOptions::builder().unique(unique).build())
                .build()
        }

        // Enforce unique identifiers across all application collections.
        // These indexes support stable document lookups.
        self.users.create_index(idx(doc! {"id": 1}, true)).await?;
        self.subjects.create_index(idx(doc! {"id": 1}, true)).await?;
        self.categories.create_index(idx(doc! {"id": 1}, true)).await?;
        self.questions.create_index(idx(doc! {"id": 1}, true)).await?;
        self.examinations.create_index(idx(doc! {"id": 1}, true)).await?;
        self.attempts.create_index(idx(doc! {"id": 1}, true)).await?;
        self.sessions.create_index(idx(doc! {"id": 1}, true)).await?;
        self.audit_logs.create_index(idx(doc! {"id": 1}, true)).await?;

        // Support unique email-based login lookups, role-based user listings,
        // and password-reset token hash lookups.
        self.users.create_index(idx(doc! {"email": 1}, true)).await?;
        self.users.create_index(idx(doc! {"role": 1, "created_at": -1}, false)).await?;
        self.users.create_index(idx(doc! {"reset_token_hash": 1}, false)).await?;

        // Enforce unique subject names and unique category names within each subject.
        self.subjects.create_index(idx(doc! {"name": 1}, true)).await?;
        self.categories.create_index(idx(doc! {"subject_id": 1, "name": 1}, true)).await?;

        // Support question filtering by archive status, subject, category,
        // and difficulty, along with chronological question listings.
        self.questions
            .create_index(idx(doc! {"archived": 1, "subject_id": 1, "category_id": 1, "difficulty": 1}, false))
            .await?;
        self.questions.create_index(idx(doc! {"created_at": -1}, false)).await?;

        // Support examination availability queries using status and scheduling boundaries.
        self.examinations
            .create_index(idx(doc! {"status": 1, "start_at": 1, "end_at": 1}, false))
            .await?;

        // Support attempt history, per-examination result queries,
        // and uniqueness of attempt numbers for each student and examination.
        self.attempts
            .create_index(idx(doc! {"exam_id": 1, "student_id": 1, "attempt_no": 1}, true))
            .await?;
        self.attempts.create_index(idx(doc! {"student_id": 1, "started_at": -1}, false)).await?;
        self.attempts.create_index(idx(doc! {"exam_id": 1, "status": 1, "scored": 1}, false)).await?;
        self.attempts.create_index(idx(doc! {"status": 1, "deadline_at": 1}, false)).await?;

        // Enforce at most one in-progress attempt per student per examination.
        // The partial unique index applies only to documents with in_progress status.
        self.attempts
            .create_index(
                IndexModel::builder()
                    .keys(doc! {"exam_id": 1, "student_id": 1})
                    .options(
                        IndexOptions::builder()
                            .unique(true)
                            .name("one_active_attempt".to_string())
                            .partial_filter_expression(doc! {"status": "in_progress"})
                            .build(),
                    )
                    .build(),
            )
            .await?;

        // Support user-based session lookups and automatically remove expired sessions.
        // MongoDB TTL deletion is asynchronous and does not replace application-level
        // session expiration checks.
        self.sessions.create_index(idx(doc! {"user_id": 1}, false)).await?;
        self.sessions
            .create_index(
                IndexModel::builder()
                    .keys(doc! {"expires_at": 1})
                    .options(IndexOptions::builder().expire_after(Duration::from_secs(0)).build())
                    .build(),
            )
            .await?;

        // Support chronological retrieval of administrative audit records.
        self.audit_logs.create_index(idx(doc! {"created_at": -1}, false)).await?;
        Ok(())
    }
}
