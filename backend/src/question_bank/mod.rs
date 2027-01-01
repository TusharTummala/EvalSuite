/*
============================================================================
Question Bank Module
============================================================================

Purpose:
  Registers the question bank module and exposes its administrative routes.

Responsibilities:
  - Exposes question building, request handling, and repository modules.
  - Registers question listing, creation, retrieval, and update endpoints.
  - Registers question import and export endpoints.
  - Registers question deletion, archiving, and restoration endpoints.

============================================================================
*/

pub mod builder;
pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post},
    Router,
};

/*
============================================================================
Route Registration
============================================================================
*/

// Builds the question bank router and registers all administrative endpoints.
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
