//! Server-side session store (repository for the `sessions` collection).

use crate::database::{models::Session, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use rand::RngCore;
use sha2::{Digest, Sha256};

pub fn generate_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// Create a session and return the raw token that goes into the cookie.
pub async fn create(db: &Db, user_id: &str, ttl_hours: i64, user_agent: &str) -> AppResult<String> {
    let token = generate_token();
    let now = now_ms();
    let session = Session {
        id: hash_token(&token),
        user_id: user_id.to_string(),
        created_at: now,
        expires_at: BsonDateTime::from_millis(now + ttl_hours * 3_600_000),
        user_agent: user_agent.chars().take(200).collect(),
    };
    db.sessions.insert_one(&session).await?;
    Ok(token)
}

pub async fn find_valid(db: &Db, id: &str) -> AppResult<Option<Session>> {
    let session = db.sessions.find_one(doc! {"id": id}).await?;
    Ok(session.filter(|s| s.expires_at.timestamp_millis() > now_ms()))
}

pub async fn revoke(db: &Db, id: &str) -> AppResult<()> {
    db.sessions.delete_one(doc! {"id": id}).await?;
    Ok(())
}

/// Revoke every session of a user, optionally keeping the current one.
pub async fn revoke_all(db: &Db, user_id: &str, keep: Option<&str>) -> AppResult<u64> {
    let mut filter = doc! {"user_id": user_id};
    if let Some(keep) = keep {
        filter.insert("id", doc! {"$ne": keep});
    }
    Ok(db.sessions.delete_many(filter).await?.deleted_count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_unique_and_hash_is_stable() {
        let a = generate_token();
        let b = generate_token();
        assert_ne!(a, b);
        assert_eq!(a.len(), 64);
        assert_eq!(hash_token(&a), hash_token(&a));
        assert_ne!(hash_token(&a), a);
    }
}
