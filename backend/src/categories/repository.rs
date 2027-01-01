
/*
============================================================================
Category Repository
============================================================================

Purpose:
  Provides database operations for the MongoDB categories collection.

Responsibilities:
  - Retrieves categories, optionally filtered by subject.
  - Looks up categories by their identifiers.
  - Performs case-insensitive category name lookups within a subject.
  - Inserts new categories and updates existing category names.
  - Deletes individual categories or all categories belonging to a subject.

============================================================================
*/

use crate::database::{collect, models::Category, regex_escape, Db};
use crate::errors::AppResult;
use mongodb::bson::doc;

// Retrieves categories, optionally filtering by subject ID.
// Returns the matching categories sorted alphabetically by name.
pub async fn list(db: &Db, subject_id: Option<&str>) -> AppResult<Vec<Category>> {
    let filter = match subject_id {
        Some(s) if !s.is_empty() => doc! {"subject_id": s},
        _ => doc! {},
    };
    let cursor = db.categories.find(filter).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

// Retrieves a category using its unique identifier.
// Returns None when no matching category exists.
pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Category>> {
    Ok(db.categories.find_one(doc! {"id": id}).await?)
}

// Finds a category by name within a subject using a case-insensitive exact match.
// Trims surrounding whitespace and escapes regex metacharacters before querying.
pub async fn find_by_name_ci(db: &Db, subject_id: &str, name: &str) -> AppResult<Option<Category>> {
    let filter = doc! {
        "subject_id": subject_id,
        "name": {"$regex": format!("^{}$", regex_escape(name.trim())), "$options": "i"},
    };
    Ok(db.categories.find_one(filter).await?)
}

// Inserts a new category document into the categories collection.
pub async fn insert(db: &Db, category: &Category) -> AppResult<()> {
    db.categories.insert_one(category).await?;
    Ok(())
}

// Updates the name of the category identified by its ID.
pub async fn rename(db: &Db, id: &str, name: &str) -> AppResult<()> {
    db.categories.update_one(doc! {"id": id}, doc! {"$set": {"name": name}}).await?;
    Ok(())
}

// Deletes a single category using its unique identifier.
pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.categories.delete_one(doc! {"id": id}).await?;
    Ok(())
}

// Deletes every category associated with the specified subject.
pub async fn delete_for_subject(db: &Db, subject_id: &str) -> AppResult<()> {
    db.categories.delete_many(doc! {"subject_id": subject_id}).await?;
    Ok(())
}
