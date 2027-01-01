
/*
============================================================================
User Repository
============================================================================

Purpose:
  Provides database operations for the users collection.

Responsibilities:
  - Retrieve user accounts by ID, email, and password-reset token hash.
  - Insert user records and count accounts by role.
  - Update account details, passwords, and password-reset tokens.
  - List students with optional search, activation filters, and pagination.
  - Retrieve student information for examination eligibility workflows.
  - Verify whether a user has a specified role.

============================================================================
*/

use crate::database::{collect, contains_ci, models::{Role, User}, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};
use std::collections::HashMap;

/*
============================================================================
User Retrieval
============================================================================
*/

// Retrieves a user by their application-level ID.
// Returns None when no matching account exists.
pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"id": id}).await?)
}

// Retrieves a user by their email address.
pub async fn find_by_email(db: &Db, email: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"email": email}).await?)
}

// Retrieves a user using the stored password-reset token hash.
pub async fn find_by_reset_hash(db: &Db, hash: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"reset_token_hash": hash}).await?)
}

/*
============================================================================
User Persistence and Role Counts
============================================================================
*/

// Inserts a new user record into the users collection.
pub async fn insert(db: &Db, user: &User) -> AppResult<()> {
    db.users.insert_one(user).await?;
    Ok(())
}

// Returns the total number of administrator accounts.
pub async fn count_admins(db: &Db) -> AppResult<u64> {
    Ok(db.users.count_documents(doc! {"role": "admin"}).await?)
}

// Returns the total number of student accounts.
pub async fn count_students(db: &Db) -> AppResult<u64> {
    Ok(db.users.count_documents(doc! {"role": "student"}).await?)
}

/*
============================================================================
Account Updates
============================================================================
*/

// Updates a user's name and records the modification timestamp.
pub async fn update_name(db: &Db, id: &str, name: &str) -> AppResult<()> {
    db.users
        .update_one(doc! {"id": id}, doc! {"$set": {"name": name, "updated_at": now_ms()}})
        .await?;
    Ok(())
}

// Replaces a user's password hash and removes any existing password-reset token fields.
pub async fn set_password(db: &Db, id: &str, hash: &str) -> AppResult<()> {
    db.users
        .update_one(
            doc! {"id": id},
            doc! {
                "$set": {"password_hash": hash, "updated_at": now_ms()},
                "$unset": {"reset_token_hash": "", "reset_expires_at": ""},
            },
        )
        .await?;
    Ok(())
}

// Stores a password-reset token hash and its expiration timestamp.
pub async fn set_reset_token(db: &Db, id: &str, hash: &str, expires_at: i64) -> AppResult<()> {
    db.users
        .update_one(
            doc! {"id": id},
            doc! {"$set": {"reset_token_hash": hash, "reset_expires_at": expires_at}},
        )
        .await?;
    Ok(())
}

// Applies the supplied field updates and refreshes the modification timestamp.
pub async fn update_fields(db: &Db, id: &str, mut set: Document) -> AppResult<()> {
    set.insert("updated_at", now_ms());
    db.users.update_one(doc! {"id": id}, doc! {"$set": set}).await?;
    Ok(())
}

/*
============================================================================
Student Listing
============================================================================
*/

// Retrieves a paginated list of student accounts.
// Supports optional case-insensitive name/email search and activation filtering.
// Returns the matching records together with the total count before pagination.
pub async fn list_students(
    db: &Db,
    search: Option<&str>,
    active: Option<bool>,
    skip: u64,
    limit: u64,
) -> AppResult<(Vec<User>, u64)> {
    let mut filter = doc! {"role": "student"};
    if let Some(s) = search.filter(|s| !s.trim().is_empty()) {
        let re = contains_ci(s.trim());
        filter.insert("$or", vec![doc! {"name": re.clone()}, doc! {"email": re}]);
    }
    if let Some(a) = active {
        filter.insert("active", a);
    }
    let total = db.users.count_documents(filter.clone()).await?;
    let cursor = db.users.find(filter).sort(doc! {"created_at": -1}).skip(skip).limit(limit as i64).await?;
    Ok((collect(cursor).await?, total))
}

/*
============================================================================
Active Student Retrieval
============================================================================
*/

// Retrieves all active student accounts in alphabetical order.
// Used by the examination eligibility picker.
pub async fn all_active_students(db: &Db) -> AppResult<Vec<User>> {
    let cursor = db.users.find(doc! {"role": "student", "active": true}).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

/*
============================================================================
Bulk User Information Lookup
============================================================================
*/

// Retrieves names and email addresses for the supplied user IDs.
// Returns a map keyed by user ID; IDs without matching records are omitted.
pub async fn names_by_ids(db: &Db, ids: &[String]) -> AppResult<HashMap<String, (String, String)>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let cursor = db.users.find(doc! {"id": {"$in": ids}}).await?;
    Ok(collect(cursor).await?.into_iter().map(|u| (u.id, (u.name, u.email))).collect())
}

/*
============================================================================
Role Verification
============================================================================
*/

// Checks whether the specified user ID belongs to an account with the requested role.
pub async fn ensure_role_exists(db: &Db, id: &str, role: Role) -> AppResult<bool> {
    let role_str = match role {
        Role::Admin => "admin",
        Role::Student => "student",
    };
    Ok(db.users.count_documents(doc! {"id": id, "role": role_str}).await? > 0)
}
