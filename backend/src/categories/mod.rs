//! Categories / topics inside a subject (FR-12).

pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/categories", get(handlers::list))
        .route("/admin/categories", post(handlers::create))
        .route("/admin/categories/{id}", put(handlers::update).delete(handlers::delete))
}
