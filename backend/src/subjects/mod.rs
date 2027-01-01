//! Subjects (FR-12): top-level grouping of questions.

pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/subjects", get(handlers::list))
        .route("/admin/subjects", post(handlers::create))
        .route("/admin/subjects/{id}", axum::routing::put(handlers::update).delete(handlers::delete))
}
