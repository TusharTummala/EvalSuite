//! Repository for the `questions` collection.

use crate::database::{collect, models::Question, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};
use std::collections::HashMap;

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Question>> {
    Ok(db.questions.find_one(doc! {"id": id}).await?)
}

/// Fetch questions by id, preserving the order of `ids`. Missing ids are skipped.
pub async fn find_many_ordered(db: &Db, ids: &[String]) -> AppResult<Vec<Question>> {
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let cursor = db.questions.find(doc! {"id": {"$in": ids}}).await?;
    let mut by_id: HashMap<String, Question> = collect(cursor).await?.into_iter().map(|q| (q.id.clone(), q)).collect();
    Ok(ids.iter().filter_map(|id| by_id.remove(id)).collect())
}

pub async fn insert(db: &Db, question: &Question) -> AppResult<()> {
    db.questions.insert_one(question).await?;
    Ok(())
}

pub async fn replace(db: &Db, question: &Question) -> AppResult<()> {
    db.questions.replace_one(doc! {"id": &question.id}, question).await?;
    Ok(())
}

pub async fn set_archived(db: &Db, id: &str, archived: bool, now: i64) -> AppResult<()> {
    db.questions
        .update_one(doc! {"id": id}, doc! {"$set": {"archived": archived, "updated_at": now}})
        .await?;
    Ok(())
}

pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.questions.delete_one(doc! {"id": id}).await?;
    Ok(())
}

pub async fn list(db: &Db, filter: Document, sort: Document, skip: u64, limit: u64) -> AppResult<(Vec<Question>, u64)> {
    let total = db.questions.count_documents(filter.clone()).await?;
    let cursor = db.questions.find(filter).sort(sort).skip(skip).limit(limit as i64).await?;
    Ok((collect(cursor).await?, total))
}

pub async fn all_matching(db: &Db, filter: Document) -> AppResult<Vec<Question>> {
    let cursor = db.questions.find(filter).sort(doc! {"created_at": 1}).await?;
    collect(cursor).await
}

pub async fn count_all(db: &Db) -> AppResult<u64> {
    Ok(db.questions.count_documents(doc! {"archived": false}).await?)
}

pub async fn count_for_subject(db: &Db, subject_id: &str) -> AppResult<u64> {
    Ok(db.questions.count_documents(doc! {"subject_id": subject_id}).await?)
}

pub async fn count_for_category(db: &Db, category_id: &str) -> AppResult<u64> {
    Ok(db.questions.count_documents(doc! {"category_id": category_id}).await?)
}

/// FR-18: record that questions were included in a published examination.
pub async fn increment_usage(db: &Db, ids: &[String]) -> AppResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    db.questions.update_many(doc! {"id": {"$in": ids}}, doc! {"$inc": {"usage_count": 1}}).await?;
    Ok(())
}
