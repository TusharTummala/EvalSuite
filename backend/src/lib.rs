//! EvalSuite backend library crate (the binary lives in `main.rs`).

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

#[derive(Clone)]
pub struct AppState {
    pub db: database::Db,
    pub config: Arc<config::Config>,
    pub limiter: Arc<auth::limiter::LoginLimiter>,
}
