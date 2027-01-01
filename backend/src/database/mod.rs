//! MongoDB connection, typed collection handles and index definitions.
//!
//! Only repository modules (`*/repository.rs`) should touch these collections directly.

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

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Drain a cursor into a vector.
pub async fn collect<T>(cursor: Cursor<T>) -> AppResult<Vec<T>>
where
    T: DeserializeOwned + Unpin + Send + Sync,
{
    Ok(cursor.try_collect().await?)
}

/// Escape user text for safe use inside a MongoDB `$regex`.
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

/// Case-insensitive "contains" filter fragment.
pub fn contains_ci(input: &str) -> Document {
    doc! { "$regex": regex_escape(input), "$options": "i" }
}

impl Db {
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

    /// Drop the whole database (used by integration tests only).
    pub async fn drop_database(&self) -> AppResult<()> {
        let name = self.users.namespace().db;
        self.users.client().database(&name).drop().await?;
        Ok(())
    }

    /// Create every index the application relies on (idempotent).
    pub async fn ensure_indexes(&self) -> AppResult<()> {
        fn idx(keys: Document, unique: bool) -> IndexModel {
            IndexModel::builder()
                .keys(keys)
                .options(IndexOptions::builder().unique(unique).build())
                .build()
        }

        // Stable id lookups.
        self.users.create_index(idx(doc! {"id": 1}, true)).await?;
        self.subjects.create_index(idx(doc! {"id": 1}, true)).await?;
        self.categories.create_index(idx(doc! {"id": 1}, true)).await?;
        self.questions.create_index(idx(doc! {"id": 1}, true)).await?;
        self.examinations.create_index(idx(doc! {"id": 1}, true)).await?;
        self.attempts.create_index(idx(doc! {"id": 1}, true)).await?;
        self.sessions.create_index(idx(doc! {"id": 1}, true)).await?;
        self.audit_logs.create_index(idx(doc! {"id": 1}, true)).await?;

        // Login lookup + role listing.
        self.users.create_index(idx(doc! {"email": 1}, true)).await?;
        self.users.create_index(idx(doc! {"role": 1, "created_at": -1}, false)).await?;
        self.users.create_index(idx(doc! {"reset_token_hash": 1}, false)).await?;

        // Catalogue.
        self.subjects.create_index(idx(doc! {"name": 1}, true)).await?;
        self.categories.create_index(idx(doc! {"subject_id": 1, "name": 1}, true)).await?;

        // Question filtering.
        self.questions
            .create_index(idx(doc! {"archived": 1, "subject_id": 1, "category_id": 1, "difficulty": 1}, false))
            .await?;
        self.questions.create_index(idx(doc! {"created_at": -1}, false)).await?;

        // Examination availability.
        self.examinations
            .create_index(idx(doc! {"status": 1, "start_at": 1, "end_at": 1}, false))
            .await?;

        // Attempts: history, per-exam results, uniqueness guards.
        self.attempts
            .create_index(idx(doc! {"exam_id": 1, "student_id": 1, "attempt_no": 1}, true))
            .await?;
        self.attempts.create_index(idx(doc! {"student_id": 1, "started_at": -1}, false)).await?;
        self.attempts.create_index(idx(doc! {"exam_id": 1, "status": 1, "scored": 1}, false)).await?;
        self.attempts.create_index(idx(doc! {"status": 1, "deadline_at": 1}, false)).await?;
        // At most one in-progress attempt per student per exam (prevents double-start races).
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

        // Sessions expire automatically.
        self.sessions.create_index(idx(doc! {"user_id": 1}, false)).await?;
        self.sessions
            .create_index(
                IndexModel::builder()
                    .keys(doc! {"expires_at": 1})
                    .options(IndexOptions::builder().expire_after(Duration::from_secs(0)).build())
                    .build(),
            )
            .await?;

        self.audit_logs.create_index(idx(doc! {"created_at": -1}, false)).await?;
        Ok(())
    }
}
