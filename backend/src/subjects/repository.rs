//! Repository for the `subjects` collection.

use crate::database::{collect, models::Subject, regex_escape, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};
use std::collections::HashMap;

pub async fn list(db: &Db) -> AppResult<Vec<Subject>> {
    let cursor = db.subjects.find(doc! {}).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Subject>> {
    Ok(db.subjects.find_one(doc! {"id": id}).await?)
}

pub async fn find_by_name_ci(db: &Db, name: &str) -> AppResult<Option<Subject>> {
    let filter = doc! {"name": {"$regex": format!("^{}$", regex_escape(name.trim())), "$options": "i"}};
    Ok(db.subjects.find_one(filter).await?)
}

pub async fn insert(db: &Db, subject: &Subject) -> AppResult<()> {
    db.subjects.insert_one(subject).await?;
    Ok(())
}

pub async fn update(db: &Db, id: &str, set: Document) -> AppResult<()> {
    db.subjects.update_one(doc! {"id": id}, doc! {"$set": set}).await?;
    Ok(())
}

pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.subjects.delete_one(doc! {"id": id}).await?;
    Ok(())
}

pub async fn names_by_ids(db: &Db, ids: &[String]) -> AppResult<HashMap<String, String>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let cursor = db.subjects.find(doc! {"id": {"$in": ids}}).await?;
    Ok(collect(cursor).await?.into_iter().map(|s| (s.id, s.name)).collect())
}
