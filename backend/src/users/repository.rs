//! Repository for the `users` collection.

use crate::database::{collect, contains_ci, models::{Role, User}, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, Document};
use std::collections::HashMap;

pub async fn find_by_id(db: &Db, id: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"id": id}).await?)
}

pub async fn find_by_email(db: &Db, email: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"email": email}).await?)
}

pub async fn find_by_reset_hash(db: &Db, hash: &str) -> AppResult<Option<User>> {
    Ok(db.users.find_one(doc! {"reset_token_hash": hash}).await?)
}

pub async fn insert(db: &Db, user: &User) -> AppResult<()> {
    db.users.insert_one(user).await?;
    Ok(())
}

pub async fn count_admins(db: &Db) -> AppResult<u64> {
    Ok(db.users.count_documents(doc! {"role": "admin"}).await?)
}

pub async fn count_students(db: &Db) -> AppResult<u64> {
    Ok(db.users.count_documents(doc! {"role": "student"}).await?)
}

pub async fn update_name(db: &Db, id: &str, name: &str) -> AppResult<()> {
    db.users
        .update_one(doc! {"id": id}, doc! {"$set": {"name": name, "updated_at": now_ms()}})
        .await?;
    Ok(())
}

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

pub async fn set_reset_token(db: &Db, id: &str, hash: &str, expires_at: i64) -> AppResult<()> {
    db.users
        .update_one(
            doc! {"id": id},
            doc! {"$set": {"reset_token_hash": hash, "reset_expires_at": expires_at}},
        )
        .await?;
    Ok(())
}

pub async fn update_fields(db: &Db, id: &str, mut set: Document) -> AppResult<()> {
    set.insert("updated_at", now_ms());
    db.users.update_one(doc! {"id": id}, doc! {"$set": set}).await?;
    Ok(())
}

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

/// All active students (used by the eligibility picker).
pub async fn all_active_students(db: &Db) -> AppResult<Vec<User>> {
    let cursor = db.users.find(doc! {"role": "student", "active": true}).sort(doc! {"name": 1}).await?;
    collect(cursor).await
}

/// `id -> name` lookup for a set of user ids.
pub async fn names_by_ids(db: &Db, ids: &[String]) -> AppResult<HashMap<String, (String, String)>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let cursor = db.users.find(doc! {"id": {"$in": ids}}).await?;
    Ok(collect(cursor).await?.into_iter().map(|u| (u.id, (u.name, u.email))).collect())
}

pub async fn ensure_role_exists(db: &Db, id: &str, role: Role) -> AppResult<bool> {
    let role_str = match role {
        Role::Admin => "admin",
        Role::Student => "student",
    };
    Ok(db.users.count_documents(doc! {"id": id, "role": role_str}).await? > 0)
}
