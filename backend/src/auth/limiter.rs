//! Tiny in-memory login throttle (per e-mail address).

use crate::errors::{AppError, AppResult};
use std::collections::HashMap;
use std::sync::Mutex;

const MAX_FAILURES: u32 = 5;
const WINDOW_MS: i64 = 15 * 60 * 1000;

#[derive(Default)]
pub struct LoginLimiter {
    entries: Mutex<HashMap<String, (u32, i64)>>,
}

impl LoginLimiter {
    pub fn check(&self, key: &str, now: i64) -> AppResult<()> {
        let mut map = self.entries.lock().unwrap();
        if let Some((count, since)) = map.get(key).copied() {
            if now - since > WINDOW_MS {
                map.remove(key);
            } else if count >= MAX_FAILURES {
                return Err(AppError::TooManyRequests);
            }
        }
        Ok(())
    }

    pub fn record_failure(&self, key: &str, now: i64) {
        let mut map = self.entries.lock().unwrap();
        let entry = map.entry(key.to_string()).or_insert((0, now));
        if now - entry.1 > WINDOW_MS {
            *entry = (0, now);
        }
        entry.0 += 1;
        if map.len() > 10_000 {
            map.retain(|_, (_, since)| now - *since <= WINDOW_MS);
        }
    }

    pub fn clear(&self, key: &str) {
        self.entries.lock().unwrap().remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_after_five_failures_and_recovers() {
        let l = LoginLimiter::default();
        for _ in 0..5 {
            assert!(l.check("a@b.c", 1000).is_ok());
            l.record_failure("a@b.c", 1000);
        }
        assert!(l.check("a@b.c", 2000).is_err());
        assert!(l.check("other@b.c", 2000).is_ok());
        assert!(l.check("a@b.c", 1000 + WINDOW_MS + 1).is_ok());
        l.clear("a@b.c");
        assert!(l.check("a@b.c", 2000).is_ok());
    }
}
