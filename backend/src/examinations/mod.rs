
/*
============================================================================
Examination Management Module
============================================================================

Provides administrative examination management and question paper generation
functionality (FR-19 through FR-32).

Responsibilities:
  - Expose examination management API endpoints.
  - Manage examination creation, retrieval, updates, and deletion.
  - Support manual and automatic question paper generation.
  - Manage examination previews and publication.
  - Handle examination archiving and result release.
  - Provide examination results, analytics, and leaderboards.

Submodules:
  - analytics: Examination performance statistics and question-level accuracy.
  - generator: Question selection, paper generation, and snapshot construction.
  - handlers: Administrative examination API request handlers.
  - repository: MongoDB persistence operations for examinations.
  - rules: Examination validation, construction, and lifecycle rules.

============================================================================
*/

pub mod analytics;
pub mod generator;
pub mod handlers;
pub mod repository;
pub mod rules;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

/* Registers all administrative examination endpoints on the application router. */
pub fn routes() -> Router<AppState> {
    Router::new()
        /* Examination listing and creation. */
        .route("/admin/exams", get(handlers::list).post(handlers::create))

        /* Automatic question paper generation preview. */
        .route("/admin/exams/generate-paper", post(handlers::generate))

        /* Individual examination retrieval, updates, and deletion. */
        .route(
            "/admin/exams/{id}",
            get(handlers::get).put(handlers::update).delete(handlers::delete),
        )

        /* Manual question paper configuration and preview. */
        .route("/admin/exams/{id}/paper", put(handlers::set_paper))
        .route("/admin/exams/{id}/preview", get(handlers::preview))

        /* Examination publication and lifecycle management. */
        .route("/admin/exams/{id}/publish", post(handlers::publish))
        .route("/admin/exams/{id}/archive", post(handlers::archive))
        .route("/admin/exams/{id}/release-results", post(handlers::release_results))

        /* Examination results and downloadable CSV export. */
        .route("/admin/exams/{id}/results", get(handlers::results))
        .route("/admin/exams/{id}/results/export", get(handlers::results_export))

        /* Examination performance analytics and leaderboard. */
        .route("/admin/exams/{id}/analytics", get(handlers::analytics))
        .route("/admin/exams/{id}/leaderboard", get(handlers::leaderboard_handler))
}
