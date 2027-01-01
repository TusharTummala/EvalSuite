/*
 =============================================================================
 Student Examination Module
 =============================================================================

 Implements the student examination workflow, including examination
 discovery, attempt management, answer submission, and result retrieval.

 Responsibilities:
   - Expose the student examination handlers, repository, service, and view modules.
   - Register routes for browsing published examinations and viewing instructions.
   - Register routes for starting and resuming examination attempts.
   - Register routes for retrieving and updating attempt state.
   - Register routes for submitting attempts and retrieving results.
   - Expose student examination history, leaderboards, and performance analytics.

 =============================================================================
*/

pub mod handlers;
pub mod repository;
pub mod service;
pub mod view;

use crate::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

/*
 Constructs the student examination router.

 Registers all student-facing examination endpoints and associates each
 route with its corresponding handler.
*/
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