
/*
 =============================================================================
 API Module
 =============================================================================

 Implements the HTTP layer of the EvalSuite backend and assembles the
 application routes, middleware, and API documentation endpoints.

 Responsibilities:
   - Assemble and configure the application API router.
   - Register routes for authentication, users, subjects, and categories.
   - Register question bank, examination, and attempt management routes.
   - Expose a health check endpoint for service availability monitoring.
   - Provide administrator dashboard statistics and recent examination activity.
   - Serve the OpenAPI specification and Swagger UI documentation.
   - Configure CORS, origin validation, security headers, and HTTP tracing.
   - Enforce administrator authorization for protected endpoints.

 =============================================================================
*/

pub mod audit;
pub mod common;
pub mod openapi;

use crate::attempts::repository as attempts_repo;
use crate::errors::AppResult;
use crate::examinations::repository as exams_repo;
use crate::middleware::{auth::AdminUser, origin_check, security_headers};
use crate::question_bank::repository as questions_repo;
use crate::users::repository as users_repo;
use crate::{attempts, auth, categories, examinations, question_bank, subjects, users, AppState};
use axum::{
    http::{header, HeaderValue, Method},
    middleware::from_fn_with_state,
    response::Html,
    routing::get,
    Json, Router,
};
use serde_json::{json, Value};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

/*
 Constructs the application router and registers all API endpoints.
 Configures shared application state, security middleware, CORS, and request tracing.
*/
pub fn router(state: AppState) -> Router {
    let api = Router::new()
        .route("/health", get(health))
        .route("/admin/dashboard", get(dashboard))
        .route("/admin/audit-logs", get(audit::list))
        .merge(auth::routes())
        .merge(users::routes())
        .merge(subjects::routes())
        .merge(categories::routes())
        .merge(question_bank::routes())
        .merge(examinations::routes())
        .merge(attempts::routes());

    let origin = state
        .config
        .frontend_origin
        .parse::<HeaderValue>()
        .unwrap_or_else(|_| HeaderValue::from_static("http://localhost:3000"));
    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_credentials(true)
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE]);

    let [h1, h2, h3] = security_headers();
    Router::new()
        .nest("/api/v1", api)
        .route("/api/openapi.json", get(openapi_json))
        .route("/api/docs", get(swagger_ui))
        .layer(from_fn_with_state(state.clone(), origin_check))
        .layer(cors)
        .layer(h1)
        .layer(h2)
        .layer(h3)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

/*
 Returns the backend health status, service identifier, and application version.
*/
async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "service": "evalsuite-backend", "version": env!("CARGO_PKG_VERSION") }))
}

/*
 Returns the generated OpenAPI specification as a JSON response.
*/
async fn openapi_json() -> Json<Value> {
    Json(openapi::spec())
}

/*
 Serves the Swagger UI interface for interactive API documentation.
 Loads the OpenAPI specification and enables credential-based requests.
*/
async fn swagger_ui() -> Html<&'static str> {
    Html(
        r##"<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>EvalSuite API</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#swagger-ui", withCredentials: true });
    </script>
  </body>
</html>"##,
    )
}

/*
 Retrieves aggregated examination statistics and recent submitted attempts.
 Requires administrator authorization to access dashboard information.
*/
async fn dashboard(axum::extract::State(state): axum::extract::State<AppState>, _admin: AdminUser) -> AppResult<Json<Value>> {
    let db = &state.db;
    let recent = attempts_repo::recent_submitted(db, 8).await?;
    let mut student_ids: Vec<String> = recent.iter().map(|a| a.student_id.clone()).collect();
    let mut exam_ids: Vec<String> = recent.iter().map(|a| a.exam_id.clone()).collect();
    student_ids.sort();
    student_ids.dedup();
    exam_ids.sort();
    exam_ids.dedup();
    let students = users_repo::names_by_ids(db, &student_ids).await?;
    let exams = exams_repo::find_many(db, &exam_ids).await?;
    let recent_items: Vec<Value> = recent
        .iter()
        .map(|a| {
            json!({
                "attempt_id": a.id,
                "exam_id": a.exam_id,
                "exam_title": exams.iter().find(|e| e.id == a.exam_id).map(|e| e.title.clone()).unwrap_or_default(),
                "student_name": students.get(&a.student_id).map(|s| s.0.clone()).unwrap_or_default(),
                "percentage": a.percentage,
                "passed": a.passed,
                "submitted_at": a.submitted_at,
            })
        })
        .collect();
    Ok(Json(json!({
        "students": users_repo::count_students(db).await?,
        "questions": questions_repo::count_all(db).await?,
        "exams_draft": exams_repo::count_by_status(db, "draft").await?,
        "exams_published": exams_repo::count_by_status(db, "published").await?,
        "exams_archived": exams_repo::count_by_status(db, "archived").await?,
        "attempts": attempts_repo::count_all(db).await?,
        "recent_attempts": recent_items,
    })))
}
