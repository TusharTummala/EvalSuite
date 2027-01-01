/*
============================================================================
End-to-End API Integration Tests
============================================================================

Purpose:
  Validates EvalSuite's complete API workflows by executing requests against
  the actual Axum router and a real MongoDB database.

Functionality:
  - Initializes an isolated test database and seeds the administrator account.
  - Tests administrator authentication and exam configuration.
  - Tests subject creation, question management, and exam publishing.
  - Tests student registration, authentication, and exam participation.
  - Validates answer submission, attempt resumption, and submission handling.
  - Verifies scoring, result visibility, and pass/fail calculations.
  - Tests administrator results, analytics, leaderboard, and question usage.
  - Validates password reset and session revocation.
  - Verifies role-based access restrictions and API response statuses.

Test Scenarios:
  - Complete administrator-to-student exam lifecycle.
  - Published exam paper immutability.
  - Student attempt limits and answer submission restrictions.
  - Score calculation and result validation.
  - Administrator-only endpoint protection.
  - Password reset and session invalidation.

Requirements:
  - A running MongoDB instance.
  - MONGODB_URI_TEST environment variable pointing to the test database server.

Execution:
  MONGODB_URI_TEST=mongodb://localhost:27017 cargo test --test e2e_api -- --nocapture

Notes:
  Tests are skipped when MONGODB_URI_TEST is not configured.
  Each test creates a uniquely named temporary database and drops it
  after successful execution.

============================================================================
*/

use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    Router,
};


use evalsuite::{api, auth::limiter::LoginLimiter, config::Config, database::Db, users, AppState};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use std::sync::Arc;
use tower::ServiceExt;


struct Client {
    app: Router,
    cookie: Option<String>,
}


impl Client {
    fn new(app: Router) -> Self {
        Client { app, cookie: None }
    }

    async fn call(&mut self, method: Method, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
        let mut req = Request::builder().method(method).uri(format!("/api/v1{uri}"));
        if let Some(c) = &self.cookie {
            req = req.header(header::COOKIE, c.clone());
        }
        let req = match body {
            Some(b) => req.header(header::CONTENT_TYPE, "application/json").body(Body::from(b.to_string())).unwrap(),
            None => req.body(Body::empty()).unwrap(),
        };
        let res = self.app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        if let Some(sc) = res.headers().get(header::SET_COOKIE).and_then(|v| v.to_str().ok()) {
            let pair = sc.split(';').next().unwrap().to_string();
            self.cookie = if pair.ends_with('=') { None } else { Some(pair) };
        }
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, json)
    }
}


fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}


#[tokio::test]
async fn full_exam_lifecycle() {
    let Ok(uri) = std::env::var("MONGODB_URI_TEST") else {
        eprintln!("MONGODB_URI_TEST not set - skipping end-to-end test");
        return;
    };

    let mut cfg = Config::for_tests();
    cfg.mongo_uri = uri;
    cfg.mongo_db = format!("evalsuite_e2e_{}", uuid_suffix());

    let db = Db::connect(&cfg).await.expect("mongo");
    db.ensure_indexes().await.unwrap();
    users::seed_admin(&db, &cfg).await.unwrap();

    let state = AppState { db: db.clone(), config: Arc::new(cfg.clone()), limiter: Arc::new(LoginLimiter::default()) };
    let app = api::router(state);

    // --- admin sets up the catalogue, questions and an exam
    let mut admin = Client::new(app.clone());
    let (s, _) = admin.call(Method::POST, "/auth/login", Some(json!({"email": cfg.admin_email, "password": cfg.admin_password}))).await;
    assert_eq!(s, StatusCode::OK);

    let (_, subject) = admin.call(Method::POST, "/admin/subjects", Some(json!({"name": "Mathematics"}))).await;
    let subject_id = subject["id"].as_str().unwrap().to_string();

    let mut question_ids = vec![];
    for i in 0..3 {
        let (s, q) = admin
            .call(
                Method::POST,
                "/admin/questions",
                Some(json!({
                    "kind": "mcq", "text": format!("Question number {i}?"),
                    "options": ["right", "wrong", "also wrong"], "correct_index": 0,
                    "subject_id": subject_id, "difficulty": "easy", "marks": 2, "negative_marks": 0.5
                })),
            )
            .await;
        assert_eq!(s, StatusCode::OK, "{q}");
        question_ids.push(q["id"].as_str().unwrap().to_string());
    }

    let (s, exam) = admin
        .call(
            Method::POST,
            "/admin/exams",
            Some(json!({
                "title": "Algebra quiz", "start_at": now_ms() - 60_000, "end_at": now_ms() + 3_600_000,
                "duration_minutes": 30, "max_attempts": 1, "pass_percentage": 50,
                "eligibility": {"mode": "all", "student_ids": []},
                "result_visibility": "immediate", "shuffle_questions": true, "shuffle_options": true
            })),
        )
        .await;
    assert_eq!(s, StatusCode::OK, "{exam}");

    let exam_id = exam["id"].as_str().unwrap().to_string();
    let (s, _) = admin.call(Method::PUT, &format!("/admin/exams/{exam_id}/paper"), Some(json!({"question_ids": question_ids}))).await;
    assert_eq!(s, StatusCode::OK);

    let (s, p) = admin.call(Method::POST, &format!("/admin/exams/{exam_id}/publish"), None).await;
    assert_eq!(s, StatusCode::OK, "{p}");
    assert_eq!(p["total_marks"], 6.0);

    // Published papers are frozen.
    let (s, _) = admin.call(Method::PUT, &format!("/admin/exams/{exam_id}/paper"), Some(json!({"question_ids": []}))).await;
    assert_eq!(s, StatusCode::CONFLICT);

    // --- student registers, takes the exam
    let mut student = Client::new(app.clone());
    let (s, _) = student
        .call(Method::POST, "/auth/register", Some(json!({"name": "Sam Student", "email": "sam@example.com", "password": "Passw0rd!"})))
        .await;
    assert_eq!(s, StatusCode::OK);

    let (s, _) = student.call(Method::GET, "/admin/students", None).await;
    assert_eq!(s, StatusCode::FORBIDDEN, "students must not reach admin endpoints");

    let (_, list) = student.call(Method::GET, "/student/exams", None).await;
    assert_eq!(list["items"][0]["can_start"], true);

    let (s, started) = student.call(Method::POST, &format!("/student/exams/{exam_id}/start"), None).await;
    assert_eq!(s, StatusCode::OK, "{started}");

    let attempt_id = started["attempt_id"].as_str().unwrap().to_string();

    // Starting again resumes the same attempt (FR-43).
    let (_, again) = student.call(Method::POST, &format!("/student/exams/{exam_id}/start"), None).await;
    assert_eq!(again["attempt_id"], started["attempt_id"]);
    assert_eq!(again["resumed"], true);

    let (_, view) = student.call(Method::GET, &format!("/student/attempts/{attempt_id}"), None).await;
    let questions = view["attempt"]["questions"].as_array().unwrap().clone();
    assert_eq!(questions.len(), 3);
    assert!(!view.to_string().contains("correct_option_id"));

    // Answer: 2 correct, 1 wrong. Option "right" has id "a".
    for (i, q) in questions.iter().enumerate() {
        let qid = q["question_id"].as_str().unwrap();
        let (s, _) = student
            .call(
                Method::PUT,
                &format!("/student/attempts/{attempt_id}/answers/{qid}"),
                Some(json!({"selected_option_id": if i < 2 { "a" } else { "b" }})),
            )
            .await;
        assert_eq!(s, StatusCode::OK);
    }

    // Resuming returns the saved answers.
    let (_, resumed) = student.call(Method::GET, &format!("/student/attempts/{attempt_id}"), None).await;
    assert_eq!(resumed["attempt"]["answers"].as_object().unwrap().len(), 3);

    let (s, _) = student.call(Method::POST, &format!("/student/attempts/{attempt_id}/submit"), None).await;
    assert_eq!(s, StatusCode::OK);

    // Double submit is harmless; late answers are rejected.
    let (s, _) = student.call(Method::POST, &format!("/student/attempts/{attempt_id}/submit"), None).await;
    assert_eq!(s, StatusCode::OK);

    let qid = questions[0]["question_id"].as_str().unwrap();
    let (s, _) = student
        .call(Method::PUT, &format!("/student/attempts/{attempt_id}/answers/{qid}"), Some(json!({"selected_option_id": "c"})))
        .await;
    assert_eq!(s, StatusCode::CONFLICT);

    // No attempts left.
    let (s, _) = student.call(Method::POST, &format!("/student/exams/{exam_id}/start"), None).await;
    assert_eq!(s, StatusCode::CONFLICT);

    // 2 correct (+4), 1 wrong (-0.5) => 3.5 / 6
    let (s, result) = student.call(Method::GET, &format!("/student/attempts/{attempt_id}/result"), None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(result["visible"], true);
    assert_eq!(result["summary"]["score"], 3.5);
    assert_eq!(result["summary"]["correct"], 2);
    assert_eq!(result["summary"]["incorrect"], 1);
    assert_eq!(result["summary"]["passed"], true);

    // --- admin sees results, analytics, leaderboard, export
    let (_, results) = admin.call(Method::GET, &format!("/admin/exams/{exam_id}/results"), None).await;
    assert_eq!(results["items"].as_array().unwrap().len(), 1);

    let (_, lb) = admin.call(Method::GET, &format!("/admin/exams/{exam_id}/leaderboard"), None).await;
    assert_eq!(lb["items"][0]["rank"], 1);

    let (_, an) = admin.call(Method::GET, &format!("/admin/exams/{exam_id}/analytics"), None).await;
    assert_eq!(an["attempts"], 1);

    // Question usage was tracked on publish (FR-18) and used questions cannot be hard-deleted.
    let (_, q) = admin.call(Method::GET, &format!("/admin/questions/{}", question_ids[0]), None).await;
    assert_eq!(q["question"]["usage_count"], 1);

    let (s, _) = admin.call(Method::DELETE, &format!("/admin/questions/{}", question_ids[0]), None).await;
    assert_eq!(s, StatusCode::CONFLICT);

    // --- password reset flow revokes sessions
    let (_, f) = student.call(Method::POST, "/auth/forgot-password", Some(json!({"email": "sam@example.com"}))).await;
    let token = f["reset_token"].as_str().unwrap().to_string();

    let (s, _) = student.call(Method::POST, "/auth/reset-password", Some(json!({"token": token, "password": "NewPassw0rd!"}))).await;
    assert_eq!(s, StatusCode::OK);

    let (s, _) = student.call(Method::GET, "/auth/me", None).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED, "reset must revoke existing sessions");
    
    let (s, _) = student.call(Method::POST, "/auth/login", Some(json!({"email": "sam@example.com", "password": "NewPassw0rd!"}))).await;
    assert_eq!(s, StatusCode::OK);

    db.drop_database().await.unwrap();
}

fn uuid_suffix() -> String {
    format!("{:x}", now_ms())
}
