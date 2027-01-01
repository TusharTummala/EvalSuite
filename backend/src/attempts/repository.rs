//! Repository for the `attempts` collection.
//!
//! Atomicity guarantees live here:
//! * `insert` relies on two unique indexes (attempt number, one active attempt) so concurrent
//!   "start" requests cannot create duplicate attempts.
//! * `save_answer` only succeeds while the attempt is still `in_progress`.
//! * `begin_submit` is an atomic `in_progress -> submitted` transition, so an attempt can be
//!   submitted exactly once however many times / from however many places it is triggered.

use crate::database::{
    collect,
    models::{AnswerState, Attempt},
    Db,
};
use crate::errors::AppResult;
use crate::scoring::ScoreResult;
use mongodb::{
    bson::{doc, to_bson, Document},
    options::ReturnDocument,
};

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Attempt>> {
    Ok(db.attempts.find_one(doc! {"id": id}).await?)
}

pub async fn insert(db: &Db, attempt: &Attempt) -> AppResult<()> {
    db.attempts.insert_one(attempt).await?;
    Ok(())
}

pub async fn find_active(db: &Db, exam_id: &str, student_id: &str) -> AppResult<Option<Attempt>> {
    Ok(db.attempts.find_one(doc! {"exam_id": exam_id, "student_id": student_id, "status": "in_progress"}).await?)
}

pub async fn count_for(db: &Db, exam_id: &str, student_id: &str) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {"exam_id": exam_id, "student_id": student_id}).await?)
}

pub async fn count_for_exam(db: &Db, exam_id: &str) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {"exam_id": exam_id}).await?)
}

pub async fn count_all(db: &Db) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {}).await?)
}

pub async fn list_for_student(db: &Db, student_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"student_id": student_id}).sort(doc! {"started_at": -1}).limit(500).await?;
    collect(cursor).await
}

pub async fn list_for_student_exam(db: &Db, student_id: &str, exam_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"student_id": student_id, "exam_id": exam_id})
        .sort(doc! {"attempt_no": 1})
        .await?;
    collect(cursor).await
}

/// Every submitted and scored attempt of an exam.
pub async fn list_scored_for_exam(db: &Db, exam_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"exam_id": exam_id, "status": "submitted", "scored": true})
        .sort(doc! {"submitted_at": 1})
        .await?;
    collect(cursor).await
}

pub async fn recent_submitted(db: &Db, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"status": "submitted", "scored": true})
        .sort(doc! {"submitted_at": -1})
        .limit(limit)
        .await?;
    collect(cursor).await
}

/// Autosave one answer. Returns `false` if the attempt is no longer in progress.
pub async fn save_answer(
    db: &Db,
    attempt_id: &str,
    student_id: &str,
    question_id: &str,
    state: &AnswerState,
) -> AppResult<bool> {
    let res = db
        .attempts
        .update_one(
            doc! {"id": attempt_id, "student_id": student_id, "status": "in_progress"},
            doc! {"$set": {format!("answers.{question_id}"): to_bson(state)?}},
        )
        .await?;
    Ok(res.matched_count > 0)
}

/// Atomic `in_progress -> submitted` transition. `Some(attempt)` only for the caller that won.
pub async fn begin_submit(db: &Db, attempt_id: &str, submitted_at: i64, reason: &str, time_taken: i64) -> AppResult<Option<Attempt>> {
    Ok(db
        .attempts
        .find_one_and_update(
            doc! {"id": attempt_id, "status": "in_progress"},
            doc! {"$set": {
                "status": "submitted",
                "submitted_at": submitted_at,
                "submit_reason": reason,
                "time_taken_secs": time_taken,
            }},
        )
        .return_document(ReturnDocument::After)
        .await?)
}

/// Persist the computed result. Idempotent: scoring the same answers twice yields the same data.
pub async fn store_score(db: &Db, attempt_id: &str, r: &ScoreResult) -> AppResult<()> {
    let set: Document = doc! {
        "scored": true,
        "score": r.score,
        "total_marks": r.total_marks,
        "correct": r.correct,
        "incorrect": r.incorrect,
        "unanswered": r.unanswered,
        "percentage": r.percentage,
        "passed": r.passed,
        "subject_stats": to_bson(&r.subject_stats)?,
    };
    db.attempts.update_one(doc! {"id": attempt_id}, doc! {"$set": set}).await?;
    Ok(())
}

pub async fn find_expired(db: &Db, now: i64, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"status": "in_progress", "deadline_at": {"$lte": now}}).limit(limit).await?;
    collect(cursor).await
}

pub async fn find_unscored(db: &Db, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"status": "submitted", "scored": false}).limit(limit).await?;
    collect(cursor).await
}
