
/*
============================================================================
Category Module
============================================================================

Purpose:
  Manages categories and topics associated with subjects.

Responsibilities:
  - Exposes category API handlers.
  - Provides database repository operations.
  - Registers category listing and administrative management routes.
  - Supports category creation, renaming, and deletion.

============================================================================
*/

pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

// Registers category listing and administrative category-management routes.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/categories", get(handlers::list))
        .route("/admin/categories", post(handlers::create))
        .route("/admin/categories/{id}", put(handlers::update).delete(handlers::delete))
}
