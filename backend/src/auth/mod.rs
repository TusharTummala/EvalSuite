/*
============================================================================
Authentication Module
============================================================================

Purpose:
  Provides authentication and account-management functionality.

Responsibilities:
  - Exposes registration, login, and logout handlers.
  - Manages authentication sessions and session cookies.
  - Provides password management and recovery functionality.
  - Applies login rate limiting.
  - Registers authentication and profile-management API routes.

============================================================================
*/

pub mod handlers;
pub mod limiter;
pub mod password;
pub mod session;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

// Name of the cookie used to identify an authenticated user session.
pub const SESSION_COOKIE: &str = "evalsuite_session";

// Registers all authentication, session, and account-management API routes.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/auth/register", post(handlers::register))
        .route("/auth/login", post(handlers::login))
        .route("/auth/logout", post(handlers::logout))
        .route("/auth/me", get(handlers::me))
        .route("/auth/forgot-password", post(handlers::forgot_password))
        .route("/auth/reset-password", post(handlers::reset_password))
        .route("/auth/profile", put(handlers::update_profile))
        .route("/auth/password", put(handlers::change_password))
        .route("/auth/sessions/revoke-all", post(handlers::revoke_all_sessions))
}