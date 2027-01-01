//! Examination management and paper generation (FR-19 .. FR-32, admin side).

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

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/exams", get(handlers::list).post(handlers::create))
        .route("/admin/exams/generate-paper", post(handlers::generate))
        .route(
            "/admin/exams/{id}",
            get(handlers::get).put(handlers::update).delete(handlers::delete),
        )
        .route("/admin/exams/{id}/paper", put(handlers::set_paper))
        .route("/admin/exams/{id}/preview", get(handlers::preview))
        .route("/admin/exams/{id}/publish", post(handlers::publish))
        .route("/admin/exams/{id}/archive", post(handlers::archive))
        .route("/admin/exams/{id}/release-results", post(handlers::release_results))
        .route("/admin/exams/{id}/results", get(handlers::results))
        .route("/admin/exams/{id}/results/export", get(handlers::results_export))
        .route("/admin/exams/{id}/analytics", get(handlers::analytics))
        .route("/admin/exams/{id}/leaderboard", get(handlers::leaderboard_handler))
}
