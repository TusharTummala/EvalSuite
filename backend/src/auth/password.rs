
/*
============================================================================
Password Hashing and Verification
============================================================================

Purpose:
  Provides secure password hashing and verification using Argon2id.

Responsibilities:
  - Generates salted Argon2id password hashes.
  - Verifies passwords against stored password hashes.
  - Offloads CPU-intensive operations to Tokio's blocking thread pool.
  - Performs dummy verification to reduce authentication timing differences.
  - Tests password hashing and verification behavior.

Security:
  - Uses Argon2id with 19 MiB of memory, 2 iterations, and 1 lane.
  - Generates cryptographically secure random salts using OsRng.
  - Uses the Argon2 version 0x13 configuration.

============================================================================
*/

use crate::errors::{AppError, AppResult};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Algorithm, Argon2, Params, Version,
};
use std::sync::LazyLock;

// Creates an Argon2id hasher with the configured password-hashing parameters.
fn hasher() -> Argon2<'static> {
    // Argon2id, 19 MiB memory, 2 iterations, 1 lane (OWASP minimum recommendation).
    let params = Params::new(19 * 1024, 2, 1, None).expect("valid argon2 params");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

// Generates a salted Argon2id hash for the supplied password.
pub fn hash_sync(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    hasher()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| AppError::Internal(format!("password hashing failed: {e}")))
}

// Verifies a password against an encoded Argon2 password hash.
// Returns false if the stored hash cannot be parsed or verification fails.
pub fn verify_sync(password: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => hasher().verify_password(password.as_bytes(), &parsed).is_ok(),
        Err(_) => false,
    }
}

// Runs password hashing on Tokio's blocking thread pool to avoid blocking async workers.
pub async fn hash(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || hash_sync(&password))
        .await
        .map_err(|e| AppError::Internal(e.to_string()))?
}

// Runs password verification on Tokio's blocking thread pool.
// Returns false if the blocking task fails to complete successfully.
pub async fn verify(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || verify_sync(&password, &hash)).await.unwrap_or(false)
}

// Stores a lazily generated dummy password hash for timing-resistant authentication checks.
static DUMMY_HASH: LazyLock<String> =
    LazyLock::new(|| hash_sync("evalsuite-dummy-password-1").expect("dummy hash"));

// Performs password verification against the dummy hash to reduce timing differences
// between authentication attempts for existing and unknown email addresses.
pub async fn verify_dummy(password: String) {
    let dummy = DUMMY_HASH.clone();
    let _ = verify(password, dummy).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    // Verifies successful hashing, correct-password verification, and rejection
    // of incorrect passwords and malformed encoded password hashes.
    #[test]
    fn hash_then_verify() {
        let h = hash_sync("Correct-Horse-1").unwrap();
        assert!(h.starts_with("$argon2id$"));
        assert!(verify_sync("Correct-Horse-1", &h));
        assert!(!verify_sync("wrong", &h));
        assert!(!verify_sync("anything", "not-a-hash"));
    }
}
