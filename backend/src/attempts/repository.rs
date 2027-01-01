
/*
 =============================================================================
 Attempt Repository
 =============================================================================

 Provides database operations for the examination attempts collection.

 Responsibilities:
   - Retrieve attempts by ID, student, examination, and submission status.
   - Create attempts and enforce uniqueness through database indexes.
   - Count attempts for individual students and examinations.
   - Retrieve recent, scored, expired, and unscored attempts.
   - Persist student answers while attempts remain in progress.
   - Atomically transition attempts from in-progress to submitted.
   - Store computed examination scores and subject-level statistics.

 Atomicity guarantees:
   - insert relies on unique indexes for attempt numbers and active attempts,
     preventing duplicate attempts during concurrent start requests.
   - save_answer only updates attempts that are still in progress.
   - begin_submit performs an atomic in-progress-to-submitted transition,
     ensuring that only one caller successfully initiates submission.

 =============================================================================
*/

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

/*
 Retrieves an examination attempt using its unique identifier.

 Returns None when no matching attempt exists.
*/
pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Attempt>> {
    Ok(db.attempts.find_one(doc! {"id": id}).await?)
}

/*
 Inserts a new examination attempt into the database.

 Database unique indexes enforce attempt-number and active-attempt
 constraints when concurrent requests attempt to create attempts.
*/
pub async fn insert(db: &Db, attempt: &Attempt) -> AppResult<()> {
    db.attempts.insert_one(attempt).await?;
    Ok(())
}

/*
 Retrieves the in-progress attempt for a student and examination.

 Returns None when the student has no active attempt for the examination.
*/
pub async fn find_active(db: &Db, exam_id: &str, student_id: &str) -> AppResult<Option<Attempt>> {
    Ok(db.attempts.find_one(doc! {"exam_id": exam_id, "student_id": student_id, "status": "in_progress"}).await?)
}

/*
 Counts all attempts made by a student for a specific examination.

 Includes attempts regardless of their current status.
*/
pub async fn count_for(db: &Db, exam_id: &str, student_id: &str) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {"exam_id": exam_id, "student_id": student_id}).await?)
}

/*
 Counts all attempts associated with an examination.

 Includes attempts from every student and all attempt statuses.
*/
pub async fn count_for_exam(db: &Db, exam_id: &str) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {"exam_id": exam_id}).await?)
}

/*
 Counts every examination attempt stored in the collection.
*/
pub async fn count_all(db: &Db) -> AppResult<u64> {
    Ok(db.attempts.count_documents(doc! {}).await?)
}

/*
 Retrieves a student's examination attempts in descending start-time order.

 Limits the result to the 500 most recently started attempts.
*/
pub async fn list_for_student(db: &Db, student_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"student_id": student_id}).sort(doc! {"started_at": -1}).limit(500).await?;
    collect(cursor).await
}

/*
 Retrieves all attempts made by a student for a specific examination.

 Orders the results by attempt number in ascending order.
*/
pub async fn list_for_student_exam(db: &Db, student_id: &str, exam_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"student_id": student_id, "exam_id": exam_id})
        .sort(doc! {"attempt_no": 1})
        .await?;
    collect(cursor).await
}

/*
 Retrieves all submitted and scored attempts for an examination.

 Orders the results by submission time in ascending order.
*/
pub async fn list_scored_for_exam(db: &Db, exam_id: &str) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"exam_id": exam_id, "status": "submitted", "scored": true})
        .sort(doc! {"submitted_at": 1})
        .await?;
    collect(cursor).await
}

/*
 Retrieves the most recently submitted and scored examination attempts.

 Uses the supplied limit to restrict the number of returned records.
*/
pub async fn recent_submitted(db: &Db, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db
        .attempts
        .find(doc! {"status": "submitted", "scored": true})
        .sort(doc! {"submitted_at": -1})
        .limit(limit)
        .await?;
    collect(cursor).await
}

/*
 Persists an answer update for a specific examination question.

 Matches the attempt by ID, student ID, and in-progress status so that
 answers cannot be updated through this operation after submission.
 Returns false when no matching in-progress attempt is found.
*/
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

/*
 Atomically transitions an attempt from in-progress to submitted.

 Records the submission timestamp, submission reason, and time taken.
 Returns the updated attempt only when this operation successfully
 performs the state transition.
*/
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

/*
 Persists the computed examination score and related statistics.

 Stores the overall score, marking breakdown, percentage, pass status,
 and subject-level performance data.
*/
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

/*
 Retrieves in-progress attempts whose deadlines have expired.

 Uses the supplied timestamp and limit to identify attempts eligible
 for automatic finalization.
*/
pub async fn find_expired(db: &Db, now: i64, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"status": "in_progress", "deadline_at": {"$lte": now}}).limit(limit).await?;
    collect(cursor).await
}

/*
 Retrieves submitted attempts whose scores have not yet been calculated.

 Limits the result set to support controlled processing of pending
 scoring operations.
*/
pub async fn find_unscored(db: &Db, limit: i64) -> AppResult<Vec<Attempt>> {
    let cursor = db.attempts.find(doc! {"status": "submitted", "scored": false}).limit(limit).await?;
    collect(cursor).await
}
