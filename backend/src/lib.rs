
/*
============================================================================
EvalSuite Backend Library
============================================================================

Purpose:
  Defines the backend library crate and exposes its application modules.

Responsibilities:
  - Exposes API, authentication, and middleware functionality.
  - Exposes database access and application configuration.
  - Exposes examination, question bank, and scoring functionality.
  - Exposes user, subject, category, attempt, and leaderboard modules.
  - Defines shared application state used by API handlers.

Note:
  The executable entry point is defined separately in main.rs.

============================================================================
*/

pub mod api;
pub mod attempts;
pub mod auth;
pub mod categories;
pub mod config;
pub mod database;
pub mod errors;
pub mod examinations;
pub mod leaderboard;
pub mod middleware;
pub mod question_bank;
pub mod scoring;
pub mod subjects;
pub mod users;

use std::sync::Arc;

/*
============================================================================
Shared Application State
============================================================================
*/

// Holds shared resources required by the backend application.
// Clone creates another state handle while Arc allows shared ownership
// of configuration and login limiter instances across application components.
#[derive(Clone)]
pub struct AppState {
    pub db: database::Db,
    pub config: Arc<config::Config>,
    pub limiter: Arc<auth::limiter::LoginLimiter>,
}
