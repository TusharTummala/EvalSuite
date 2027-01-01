
/*
============================================================================
Examination Repository
============================================================================

Provides MongoDB persistence operations for the examinations collection.

Responsibilities:
  - Retrieve, insert, replace, and delete examination records.
  - List examinations with optional status filtering and pagination.
  - Count examinations by status.
  - Update draft question paper selections.
  - Atomically publish examinations with immutable paper snapshots.
  - Manage examination status and result release.
  - Retrieve published examinations available to students.
  - Retrieve multiple examinations by their IDs.

============================================================================
*/

use crate::database::{collect, models::{Exam, SnapshotQuestion}, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};

/* Retrieves an examination by its application-level ID. */
pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Exam>> {
    Ok(db.examinations.find_one(doc! {"id": id}).await?)
}

/* Inserts a new examination record into the examinations collection. */
pub async fn insert(db: &Db, exam: &Exam) -> AppResult<()> {
    db.examinations.insert_one(exam).await?;
    Ok(())
}

/* Replaces the existing examination document identified by its application-level ID. */
pub async fn replace(db: &Db, exam: &Exam) -> AppResult<()> {
    db.examinations.replace_one(doc! {"id": &exam.id}, exam).await?;
    Ok(())
}

/* Deletes an examination record by its application-level ID. */
pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.examinations.delete_one(doc! {"id": id}).await?;
    Ok(())
}

/* Retrieves examinations with optional status filtering, newest-first ordering, and pagination.
   Returns the matching records together with the total count before pagination. */
pub async fn list(db: &Db, status: Option<&str>, skip: u64, limit: u64) -> AppResult<(Vec<Exam>, u64)> {
    /* Apply a status filter only when a non-empty status is provided. */
    let filter = match status.filter(|s| !s.is_empty()) {
        Some(s) => doc! {"status": s},
        None => doc! {},
    };

    /* Count all matching examinations independently of the requested page. */
    let total = db.examinations.count_documents(filter.clone()).await?;

    /* Retrieve the requested page in descending creation-time order. */
    let cursor = db.examinations.find(filter).sort(doc! {"created_at": -1}).skip(skip).limit(limit as i64).await?;

    Ok((collect(cursor).await?, total))
}

/* Counts examination records matching the specified status. */
pub async fn count_by_status(db: &Db, status: &str) -> AppResult<u64> {
    Ok(db.examinations.count_documents(doc! {"status": status}).await?)
}

/* Saves the selected question IDs and optional marks override while the examination remains a draft.
   Returns whether an examination matching the ID and draft status was found. */
pub async fn set_draft_paper(db: &Db, id: &str, ids: &[String], marks: Option<f64>) -> AppResult<bool> {
    let res = db
        .examinations
        .update_one(
            doc! {"id": id, "status": "draft"},
            doc! {"$set": {"draft_question_ids": ids, "marks_per_question": marks, "updated_at": now_ms()}},
        )
        .await?;

    Ok(res.matched_count > 0)
}

/* Atomically transitions a draft examination to published and stores its immutable paper snapshot.
   Returns false when no document was modified, including when another operation has already
   changed the examination's status. */
pub async fn publish(db: &Db, id: &str, snapshot: &[SnapshotQuestion], total_marks: f64) -> AppResult<bool> {
    let now = now_ms();

    let res = db
        .examinations
        .update_one(
            doc! {"id": id, "status": "draft"},
            doc! {"$set": {
                "status": "published",
                "snapshot": mongodb::bson::to_bson(snapshot)?,
                "total_marks": total_marks,
                "published_at": now,
                "updated_at": now,
            }},
        )
        .await?;

    Ok(res.modified_count > 0)
}

/* Updates an examination's status and records the modification timestamp. */
pub async fn set_status(db: &Db, id: &str, status: &str) -> AppResult<()> {
    db.examinations
        .update_one(doc! {"id": id}, doc! {"$set": {"status": status, "updated_at": now_ms()}})
        .await?;

    Ok(())
}

/* Marks examination results as released and updates the modification timestamp. */
pub async fn release_results(db: &Db, id: &str) -> AppResult<()> {
    db.examinations
        .update_one(doc! {"id": id}, doc! {"$set": {"results_released": true, "updated_at": now_ms()}})
        .await?;

    Ok(())
}

/* Retrieves published examinations that a student is eligible to access.
   Includes examinations open to all students and those explicitly assigned to the student. */
pub async fn list_published_for_student(db: &Db, student_id: &str) -> AppResult<Vec<Exam>> {
    let filter: Document = doc! {
        "status": "published",
        "$or": [
            {"eligibility.mode": "all"},
            {"eligibility.student_ids": student_id},
        ],
    };

    /* Order by descending start time and limit the result to 300 examinations. */
    let cursor = db.examinations.find(filter).sort(doc! {"start_at": -1}).limit(300).await?;

    collect(cursor).await
}

/* Retrieves multiple examinations whose IDs match the supplied list.
   Returns an empty vector without querying MongoDB when no IDs are provided. */
pub async fn find_many(db: &Db, ids: &[String]) -> AppResult<Vec<Exam>> {
    if ids.is_empty() {
        return Ok(vec![]);
    }

    let cursor = db.examinations.find(doc! {"id": {"$in": ids}}).await?;

    collect(cursor).await
}
