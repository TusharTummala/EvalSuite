//! Repository for the `categories` collection.

use crate::database::{collect, models::Category, regex_escape, Db};
use crate::errors::AppResult;
use mongodb::bson::doc;

pub async fn list(db: &Db, subject_id: Option<&str>) -> AppResult<Vec<Category>> {
    let filter = match subject_id {
        Some(s) if !s.is_empty() => doc! {"subject_id": s},
        _ => doc! {},
    };
    let cursor = db.categories.find(filter).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Category>> {
    Ok(db.categories.find_one(doc! {"id": id}).await?)
}

pub async fn find_by_name_ci(db: &Db, subject_id: &str, name: &str) -> AppResult<Option<Category>> {
    let filter = doc! {
        "subject_id": subject_id,
        "name": {"$regex": format!("^{}$", regex_escape(name.trim())), "$options": "i"},
    };
    Ok(db.categories.find_one(filter).await?)
}

pub async fn insert(db: &Db, category: &Category) -> AppResult<()> {
    db.categories.insert_one(category).await?;
    Ok(())
}

pub async fn rename(db: &Db, id: &str, name: &str) -> AppResult<()> {
    db.categories.update_one(doc! {"id": id}, doc! {"$set": {"name": name}}).await?;
    Ok(())
}

pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.categories.delete_one(doc! {"id": id}).await?;
    Ok(())
}

pub async fn delete_for_subject(db: &Db, subject_id: &str) -> AppResult<()> {
    db.categories.delete_many(doc! {"subject_id": subject_id}).await?;
    Ok(())
}
