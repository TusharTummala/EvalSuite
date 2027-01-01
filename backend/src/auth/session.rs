
/*
============================================================================
Server-Side Session Repository
============================================================================

Purpose:
  Manages authentication sessions stored in the MongoDB sessions collection.

Responsibilities:
  - Generates cryptographically random session tokens.
  - Hashes session tokens before storing them in the database.
  - Creates sessions with expiration timestamps and user-agent metadata.
  - Retrieves sessions and validates their expiration.
  - Revokes individual sessions or all sessions belonging to a user.
  - Optionally preserves a specified session during bulk revocation.

Security:
  - Generates 256-bit random session tokens.
  - Stores SHA-256 hashes instead of raw session tokens.
  - Returns raw tokens only when creating sessions for cookie delivery.

============================================================================
*/

use crate::database::{models::Session, now_ms, Db};
use crate::errors::AppResult;
use mongodb::bson::{doc, DateTime as BsonDateTime};
use rand::RngCore;
use sha2::{Digest, Sha256};

// Generates a cryptographically random 256-bit session token.
// Returns the token as a 64-character hexadecimal string.
pub fn generate_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

// Computes the SHA-256 hash of a session token and returns its hexadecimal representation.
// The hash is used as the session identifier stored in MongoDB.
pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

// Creates a session and returns the raw token that goes into the cookie.
// Stores only the hashed token, along with the user ID, expiration time,
// creation timestamp, and a user-agent value limited to 200 characters.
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

// Looks up a session by its stored identifier and returns it only if it has not expired.
// Returns None when the session does not exist or its expiration timestamp has passed.
pub async fn find_valid(db: &Db, id: &str) -> AppResult<Option<Session>> {
    let session = db.sessions.find_one(doc! {"id": id}).await?;
    Ok(session.filter(|s| s.expires_at.timestamp_millis() > now_ms()))
}

// Deletes a session using its stored identifier.
// Returns successfully even when no matching session exists.
pub async fn revoke(db: &Db, id: &str) -> AppResult<()> {
    db.sessions.delete_one(doc! {"id": id}).await?;
    Ok(())
}

// Revokes every session belonging to a user, optionally preserving one session.
// Returns the number of sessions deleted.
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

    // Verifies that generated tokens are unique, have the expected hexadecimal
    // length, and produce stable hashes distinct from their raw token values.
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
