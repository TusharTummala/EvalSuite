
/*
============================================================================
Subject Repository
============================================================================

Purpose:
  Provides database operations for the subjects collection.

Responsibilities:
  - List subjects in alphabetical order.
  - Retrieve subjects by ID or case-insensitive name.
  - Insert, update, and delete subject records.
  - Retrieve subject names for multiple IDs.

============================================================================
*/

use crate::database::{collect, models::Subject, regex_escape, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};
use std::collections::HashMap;

/*
============================================================================
Subject Listing and Retrieval
============================================================================
*/

// Retrieves all subjects, sorted alphabetically by name.
pub async fn list(db: &Db) -> AppResult<Vec<Subject>> {
    let cursor = db.subjects.find(doc! {}).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

// Retrieves a subject by its application-level ID.
// Returns None when no matching subject exists.
pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<Subject>> {
    Ok(db.subjects.find_one(doc! {"id": id}).await?)
}

// Finds a subject using an exact, case-insensitive name match.
// Escapes regular expression characters to treat the name as literal text.
pub async fn find_by_name_ci(db: &Db, name: &str) -> AppResult<Option<Subject>> {
    let filter = doc! {"name": {"$regex": format!("^{}$", regex_escape(name.trim())), "$options": "i"}};
    Ok(db.subjects.find_one(filter).await?)
}

/*
============================================================================
Subject Persistence
============================================================================
*/

// Inserts a new subject into the subjects collection.
pub async fn insert(db: &Db, subject: &Subject) -> AppResult<()> {
    db.subjects.insert_one(subject).await?;
    Ok(())
}

// Applies the supplied field updates to the subject matching the given ID.
pub async fn update(db: &Db, id: &str, set: Document) -> AppResult<()> {
    db.subjects.update_one(doc! {"id": id}, doc! {"$set": set}).await?;
    Ok(())
}

// Deletes the subject matching the supplied application-level ID.
pub async fn delete(db: &Db, id: &str) -> AppResult<()> {
    db.subjects.delete_one(doc! {"id": id}).await?;
    Ok(())
}

/*
============================================================================
Bulk Subject Name Retrieval
============================================================================
*/

// Retrieves subject names for the supplied IDs.
// Returns a map keyed by subject ID; IDs without matching records are omitted.
pub async fn names_by_ids(db: &Db, ids: &[String]) -> AppResult<HashMap<String, String>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let cursor = db.subjects.find(doc! {"id": {"$in": ids}}).await?;
    Ok(collect(cursor).await?.into_iter().map(|s| (s.id, s.name)).collect())
}
