//! Question bank (FR-09 .. FR-18).

pub mod builder;
pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/questions", get(handlers::list).post(handlers::create))
        .route("/admin/questions/import", post(handlers::import))
        .route("/admin/questions/export", get(handlers::export))
        .route(
            "/admin/questions/{id}",
            get(handlers::get).put(handlers::update).delete(handlers::delete),
        )
        .route("/admin/questions/{id}/archive", post(handlers::archive))
        .route("/admin/questions/{id}/restore", post(handlers::restore))
}
