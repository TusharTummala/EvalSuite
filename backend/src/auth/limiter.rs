
/*
 =============================================================================
 In-Memory Login Rate Limiter
 =============================================================================

 Implements a lightweight, per-email-address login throttle using
 synchronized in-memory state.

 Responsibilities:
   - Track consecutive failed login attempts for each email address.
   - Block authentication attempts after the configured failure threshold.
   - Reset failure counters after the configured time window expires.
   - Clear failure history following successful authentication.
   - Periodically remove expired entries when the tracked map grows large.
   - Verify throttling and recovery behavior through unit tests.

 Scope:
   - State is local to the application process.
   - Counters are not shared between multiple API instances.
   - Entries are lost when the application process restarts.

 =============================================================================
*/

use crate::errors::{AppError, AppResult};
use std::collections::HashMap;
use std::sync::Mutex;

/*
 Maximum number of failed login attempts permitted within one window
 before further authentication attempts are rejected.
*/
const MAX_FAILURES: u32 = 5;

/*
 Time window used to track failed login attempts.

 Failure counters are reset when the elapsed time exceeds this duration.
*/
const WINDOW_MS: i64 = 15 * 60 * 1000;

/*
 Stores login failure counters indexed by email address.

 Each entry contains the number of recorded failures and the timestamp
 marking the beginning of the current tracking window.
*/
#[derive(Default)]
pub struct LoginLimiter {
    entries: Mutex<HashMap<String, (u32, i64)>>,
}

impl LoginLimiter {
    /*
     Checks whether another login attempt is permitted for the given key.

     Removes expired entries and returns a rate-limit error when the
     recorded failure count has reached the configured threshold.
    */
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

    /*
     Records a failed login attempt for the specified key.

     Initializes or updates the failure counter, resets expired windows,
     and removes expired entries when the map exceeds the cleanup threshold.
    */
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

    /*
     Clears the recorded login failure history for the specified key.

     Called after successful authentication so previous failures do not
     continue to affect subsequent login attempts.
    */
    pub fn clear(&self, key: &str) {
        self.entries.lock().unwrap().remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /*
     Verifies that the limiter blocks authentication after five failures,
     keeps separate counters for different keys, allows recovery after
     the tracking window expires, and supports explicit counter clearing.
    */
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
