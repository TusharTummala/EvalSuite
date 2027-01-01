
/*
============================================================================
Subjects Module
============================================================================

Purpose:
  Implements subject management for FR-12.

Responsibilities:
  - Exposes subject handlers and repository operations.
  - Registers the authenticated subject listing endpoint.
  - Registers administrative subject creation, update, and deletion endpoints.

============================================================================
*/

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

// Builds the subjects router and registers all subject management endpoints.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/subjects", get(handlers::list))
        .route("/admin/subjects", post(handlers::create))
        .route("/admin/subjects/{id}", axum::routing::put(handlers::update).delete(handlers::delete))
}
