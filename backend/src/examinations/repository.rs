//! Repository for the `examinations` collection.

use crate::database::{collect, models::{Exam, SnapshotQuestion}, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Exam>> {
    Ok(db.examinations.find_one(doc! {"id": id}).await?)
}

pub async fn insert(db: &Db, exam: &Exam) -> AppResult<()> {
    db.examinations.insert_one(exam).await?;
    Ok(())
}

pub async fn replace(db: &Db, exam: &Exam) -> AppResult<()> {
    db.examinations.replace_one(doc! {"id": &exam.id}, exam).await?;
    Ok(())
}

pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.examinations.delete_one(doc! {"id": id}).await?;
    Ok(())
}

pub async fn list(db: &Db, status: Option<&str>, skip: u64, limit: u64) -> AppResult<(Vec<Exam>, u64)> {
    let filter = match status.filter(|s| !s.is_empty()) {
        Some(s) => doc! {"status": s},
        None => doc! {},
    };
    let total = db.examinations.count_documents(filter.clone()).await?;
    let cursor = db.examinations.find(filter).sort(doc! {"created_at": -1}).skip(skip).limit(limit as i64).await?;
    Ok((collect(cursor).await?, total))
}

pub async fn count_by_status(db: &Db, status: &str) -> AppResult<u64> {
    Ok(db.examinations.count_documents(doc! {"status": status}).await?)
}

/// Save the draft selection (only while the exam is still a draft).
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

/// Atomically move a draft to `published`, freezing the paper. Returns `false` if the exam was
/// not a draft any more (e.g. a concurrent publish), so usage counters are never double counted.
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

pub async fn set_status(db: &Db, id: &str, status: &str) -> AppResult<()> {
    db.examinations
        .update_one(doc! {"id": id}, doc! {"$set": {"status": status, "updated_at": now_ms()}})
        .await?;
    Ok(())
}

pub async fn release_results(db: &Db, id: &str) -> AppResult<()> {
    db.examinations
        .update_one(doc! {"id": id}, doc! {"$set": {"results_released": true, "updated_at": now_ms()}})
        .await?;
    Ok(())
}

/// Published examinations a given student may see.
pub async fn list_published_for_student(db: &Db, student_id: &str) -> AppResult<Vec<Exam>> {
    let filter: Document = doc! {
        "status": "published",
        "$or": [
            {"eligibility.mode": "all"},
            {"eligibility.student_ids": student_id},
        ],
    };
    let cursor = db.examinations.find(filter).sort(doc! {"start_at": -1}).limit(300).await?;
    collect(cursor).await
}

pub async fn find_many(db: &Db, ids: &[String]) -> AppResult<Vec<Exam>> {
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let cursor = db.examinations.find(doc! {"id": {"$in": ids}}).await?;
    collect(cursor).await
}
