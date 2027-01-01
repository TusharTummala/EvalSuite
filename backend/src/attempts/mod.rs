//! Student examination flow: start/resume, answer autosave, submit, results (FR-33 .. FR-48).

pub mod handlers;
pub mod repository;
pub mod service;
pub mod view;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/student/exams", get(handlers::list_exams))
        .route("/student/exams/{id}", get(handlers::get_exam))
        .route("/student/exams/{id}/start", post(handlers::start))
        .route("/student/exams/{id}/leaderboard", get(handlers::leaderboard))
        .route("/student/attempts", get(handlers::history))
        .route("/student/attempts/{id}", get(handlers::get_attempt))
        .route("/student/attempts/{id}/answers/{question_id}", put(handlers::save_answer))
        .route("/student/attempts/{id}/submit", post(handlers::submit))
        .route("/student/attempts/{id}/result", get(handlers::result))
        .route("/student/analytics", get(handlers::analytics))
}
