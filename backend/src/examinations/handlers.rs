
/*
============================================================================
Examination API Handlers
============================================================================

Implements administrative examination management endpoints and coordinates
examination rules, question paper generation, persistence, and reporting.

Responsibilities:
  - Create, retrieve, update, list, and delete examinations.
  - Configure and preview examination question papers.
  - Generate question papers automatically.
  - Publish and archive examinations.
  - Manage examination result release.
  - Retrieve and export examination results.
  - Provide examination analytics and leaderboard data.
  - Record administrative operations in the audit log.

============================================================================
*/

use super::analytics;
use super::generator::{self, GenerationConfig};
use super::repository as repo;
use super::rules::{self, ExamInput};
use crate::api::audit;
use crate::api::common::{csv_response, csv_row, paging, ApiJson, Page};
use crate::attempts::repository as attempts_repo;
use crate::database::{
    models::{Attempt, EligibilityMode, Exam, ExamStatus, Question, ResultVisibility, SnapshotQuestion},
    new_id, now_ms,
};
use crate::errors::{AppError, AppResult};
use crate::leaderboard;
use crate::middleware::auth::AdminUser;
use crate::question_bank::repository as q_repo;
use crate::subjects::repository as subject_repo;
use crate::users::repository as users_repo;
use crate::AppState;
use axum::{
    extract::{Path, Query, State},
    response::Response,
    Json,
};
use mongodb::bson::doc;
use rand::{rngs::StdRng, SeedableRng};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/* Administrative summary of an examination, including its current phase and attempt count. */
#[derive(Serialize)]
pub struct ExamSummary {
    id: String,
    title: String,
    status: ExamStatus,
    phase: &'static str,
    start_at: i64,
    end_at: i64,
    duration_minutes: i64,
    question_count: usize,
    total_marks: f64,
    max_attempts: i64,
    attempts_count: u64,
    result_visibility: ResultVisibility,
    results_released: bool,
    published_at: Option<i64>,
    created_at: i64,
}

/* Builds an examination summary and retrieves its current attempt count. */
async fn summarise(state: &AppState, e: &Exam, now: i64) -> AppResult<ExamSummary> {
    Ok(ExamSummary {
        id: e.id.clone(),
        title: e.title.clone(),
        status: e.status,
        phase: rules::phase(e, now),
        start_at: e.start_at,
        end_at: e.end_at,
        duration_minutes: e.duration_minutes,
        question_count: generator::exam_question_count(e),
        total_marks: e.total_marks,
        max_attempts: e.max_attempts,
        attempts_count: attempts_repo::count_for_exam(&state.db, &e.id).await?,
        result_visibility: e.result_visibility,
        results_released: e.results_released,
        published_at: e.published_at,
        created_at: e.created_at,
    })
}

/* Retrieves an examination by ID or returns a not-found error. */
async fn load(state: &AppState, id: &str) -> AppResult<Exam> {
    repo::find_by_id(&state.db, id).await?.ok_or_else(|| AppError::not_found("examination"))
}

/* Validates the maximum number of students allowed in a selected eligibility list. */
fn check_eligibility(exam_input: &ExamInput) -> AppResult<()> {
    if exam_input.eligibility.mode == EligibilityMode::Selected && exam_input.eligibility.student_ids.len() > 5000 {
        return Err(AppError::bad("too many students selected"));
    }
    Ok(())
}

/*
============================================================================
Examination CRUD
============================================================================
*/

/* Query parameters for filtering and paginating the examination list. */
#[derive(Deserialize)]
pub struct ListQuery {
    status: Option<String>,
    page: Option<u64>,
    limit: Option<u64>,
}

/* Lists examinations for administrators with pagination and summary information. */
pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Page<ExamSummary>>> {
    let (page, limit, skip) = paging(q.page, q.limit);
    let (exams, total) = repo::list(&state.db, q.status.as_deref(), skip, limit).await?;
    let now = now_ms();
    let mut items = Vec::with_capacity(exams.len());

    /* Build summaries using a shared timestamp for consistent phase calculations. */
    for e in &exams {
        items.push(summarise(&state, e, now).await?);
    }

    Ok(Json(Page { items, total, page, limit }))
}

/* Retrieves an examination and its current phase and attempt count. */
pub async fn get(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<String>) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;
    let attempts_count = attempts_repo::count_for_exam(&state.db, &id).await?;

    Ok(Json(json!({
        "exam": exam,
        "phase": rules::phase(&exam, now_ms()),
        "attempts_count": attempts_count,
    })))
}

/* Validates input and creates a new draft examination for the authenticated administrator. */
pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(input): ApiJson<ExamInput>,
) -> AppResult<Json<Exam>> {
    rules::validate_input(&input)?;
    check_eligibility(&input)?;

    let exam = rules::new_exam(input, &admin.id, new_id(), now_ms());
    repo::insert(&state.db, &exam).await?;

    /* Record the examination creation after successfully inserting the record. */
    audit::record(&state.db, &admin, "exam.create", "exam", &exam.id, json!({ "title": exam.title })).await;

    Ok(Json(exam))
}

/* Updates an existing examination while accounting for whether attempts already exist. */
pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<ExamInput>,
) -> AppResult<Json<Exam>> {
    check_eligibility(&input)?;

    let existing = load(&state, &id).await?;
    let has_attempts = attempts_repo::count_for_exam(&state.db, &id).await? > 0;
    let updated = rules::apply_update(existing, input, has_attempts, now_ms())?;

    repo::replace(&state.db, &updated).await?;
    audit::record(&state.db, &admin, "exam.update", "exam", &id, json!({})).await;

    Ok(Json(updated))
}

/* Deletes draft examinations; published examinations must be archived to preserve history. */
pub async fn delete(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;

    if exam.status != ExamStatus::Draft {
        return Err(AppError::conflict("only draft examinations can be deleted; archive it instead"));
    }

    repo::delete(&state.db, &id).await?;
    audit::record(&state.db, &admin, "exam.delete", "exam", &id, json!({ "title": exam.title })).await;

    Ok(Json(json!({ "ok": true })))
}

/*
============================================================================
Question Paper Management
============================================================================
*/

/* Request payload for manually configuring an examination question paper. */
#[derive(Deserialize)]
pub struct PaperInput {
    question_ids: Vec<String>,
    marks_per_question: Option<f64>,
}

/* FR-19: Configures the questions assigned to a draft examination. */
pub async fn set_paper(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(input): ApiJson<PaperInput>,
) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;

    /* Prevent modifications to the paper after publication. */
    if exam.status != ExamStatus::Draft {
        return Err(AppError::conflict("the paper of a published examination is frozen"));
    }

    if input.question_ids.len() > 500 {
        return Err(AppError::bad("an examination can contain at most 500 questions"));
    }

    /* Validate the optional uniform marks value before updating the draft paper. */
    if let Some(m) = input.marks_per_question {
        if !m.is_finite() || m <= 0.0 || m > 100.0 {
            return Err(AppError::bad("marks per question must be greater than 0 and at most 100"));
        }
    }

    /* Remove duplicate question IDs while preserving their original order. */
    let mut seen = std::collections::HashSet::new();
    let ids: Vec<String> = input.question_ids.into_iter().filter(|q| seen.insert(q.clone())).collect();

    /* Retrieve the selected questions in the requested order. */
    let found = q_repo::find_many_ordered(&state.db, &ids).await?;

    if found.len() != ids.len() {
        return Err(AppError::bad("some selected questions no longer exist"));
    }

    if found.iter().any(|q| q.archived) {
        return Err(AppError::bad("archived questions cannot be added to an examination"));
    }

    repo::set_draft_paper(&state.db, &id, &ids, input.marks_per_question).await?;

    /* Record the number of questions configured for the examination. */
    audit::record(&state.db, &admin, "exam.set_paper", "exam", &id, json!({ "questions": ids.len() })).await;

    Ok(Json(json!({ "ok": true, "question_count": ids.len() })))
}

/* FR-20 through FR-22: Generates a randomized question paper preview without saving it (FR-25). */
pub async fn generate(
    State(state): State<AppState>,
    _admin: AdminUser,
    ApiJson(cfg): ApiJson<GenerationConfig>,
) -> AppResult<Json<Value>> {
    generator::validate_config(&cfg)?;

    /* Build a filter that excludes archived questions by default. */
    let mut filter = doc! {"archived": false};

    /* Restrict the question pool to the requested subject when specified. */
    if let Some(s) = cfg.subject_id.as_deref().filter(|s| !s.is_empty()) {
        filter.insert("subject_id", s);
    }

    /* Restrict the question pool to the requested categories when provided. */
    if !cfg.category_ids.is_empty() {
        filter.insert("category_id", doc! {"$in": &cfg.category_ids});
    }

    let pool = q_repo::all_matching(&state.db, filter).await?;

    /* Use a random number generator to select questions from the available pool. */
    let mut rng = StdRng::from_entropy();
    let picked: Vec<Question> = generator::select_questions(pool, &cfg, &mut rng)?;

    /* Calculate the preview's total marks using the configured marks override when present. */
    let total: f64 = picked.iter().map(|q| cfg.marks_per_question.unwrap_or(q.marks)).sum();

    Ok(Json(json!({
        "questions": picked,
        "total_marks": (total * 100.0).round() / 100.0,
        "marks_per_question": cfg.marks_per_question,
    })))
}

/* FR-25: Returns the current draft paper or the immutable snapshot of a published examination. */
pub async fn preview(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<String>) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;

    /* Draft previews are assembled from the current question records. */
    let questions: Vec<SnapshotQuestion> = if exam.status == ExamStatus::Draft {
        let found = q_repo::find_many_ordered(&state.db, &exam.draft_question_ids).await?;

        /* Collect distinct subject IDs to retrieve their display names in one operation. */
        let mut subject_ids: Vec<String> = found.iter().map(|q| q.subject_id.clone()).collect();
        subject_ids.sort();
        subject_ids.dedup();

        let names = subject_repo::names_by_ids(&state.db, &subject_ids).await?;
        generator::build_snapshot(&found, &names, exam.marks_per_question)
    } else {
        /* Published examinations use their stored snapshot rather than current question records. */
        exam.snapshot.clone()
    };

    Ok(Json(json!({
        "exam_id": exam.id,
        "title": exam.title,
        "status": exam.status,
        "frozen": exam.status != ExamStatus::Draft,
        "total_marks": generator::total_marks(&questions),
        "questions": questions,
    })))
}

/*
============================================================================
Examination Lifecycle
============================================================================
*/

/* FR-31: Publishes a draft examination by freezing its question paper into an immutable snapshot. */
pub async fn publish(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;

    /* Only draft examinations can be published. */
    if exam.status != ExamStatus::Draft {
        return Err(AppError::conflict("only draft examinations can be published"));
    }

    if exam.draft_question_ids.is_empty() {
        return Err(AppError::bad("add at least one question before publishing"));
    }

    /* Reject publication when the examination's scheduled end time has already passed. */
    if exam.end_at <= now_ms() {
        return Err(AppError::bad("the end date is in the past; update the schedule before publishing"));
    }

    /* Selected eligibility requires at least one explicitly selected student. */
    if exam.eligibility.mode == EligibilityMode::Selected && exam.eligibility.student_ids.is_empty() {
        return Err(AppError::bad("select at least one eligible student, or open the examination to all students"));
    }

    let questions = q_repo::find_many_ordered(&state.db, &exam.draft_question_ids).await?;

    if questions.len() != exam.draft_question_ids.len() {
        return Err(AppError::bad("some selected questions no longer exist; review the paper"));
    }

    if questions.iter().any(|q| q.archived) {
        return Err(AppError::bad("the paper contains archived questions; review the paper"));
    }

    /* Resolve subject names for the question snapshot. */
    let mut subject_ids: Vec<String> = questions.iter().map(|q| q.subject_id.clone()).collect();
    subject_ids.sort();
    subject_ids.dedup();

    let names = subject_repo::names_by_ids(&state.db, &subject_ids).await?;

    /* Build the immutable paper snapshot and calculate its total marks. */
    let snapshot = generator::build_snapshot(&questions, &names, exam.marks_per_question);
    let total = generator::total_marks(&snapshot);

    /* Publish the examination only if the repository confirms the transition succeeded. */
    if !repo::publish(&state.db, &id, &snapshot, total).await? {
        return Err(AppError::conflict("this examination was already published"));
    }

    /* Update usage counts for the questions included in the published paper. */
    q_repo::increment_usage(&state.db, &exam.draft_question_ids).await?;

    audit::record(&state.db, &admin, "exam.publish", "exam", &id, json!({ "questions": snapshot.len(), "total_marks": total }))
        .await;

    Ok(Json(json!({ "ok": true, "total_marks": total, "question_count": snapshot.len() })))
}

/* Archives an existing examination and records the administrative action. */
pub async fn archive(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    load(&state, &id).await?;

    repo::set_status(&state.db, &id, "archived").await?;
    audit::record(&state.db, &admin, "exam.archive", "exam", &id, json!({})).await;

    Ok(Json(json!({ "ok": true })))
}

/* Releases examination results after verifying that the examination has been published. */
pub async fn release_results(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;

    if exam.status == ExamStatus::Draft {
        return Err(AppError::conflict("publish the examination first"));
    }

    repo::release_results(&state.db, &id).await?;
    audit::record(&state.db, &admin, "exam.release_results", "exam", &id, json!({})).await;

    Ok(Json(json!({ "ok": true })))
}

/*
============================================================================
Examination Results
============================================================================
*/

/* Represents a scored attempt enriched with the corresponding student's details. */
#[derive(Serialize)]
struct ResultRow {
    attempt_id: String,
    student_id: String,
    student_name: String,
    student_email: String,
    attempt_no: i64,
    score: f64,
    total_marks: f64,
    percentage: f64,
    passed: bool,
    correct: i64,
    incorrect: i64,
    unanswered: i64,
    time_taken_secs: i64,
    submitted_at: Option<i64>,
    submit_reason: Option<String>,
}

/* Enriches examination attempts with student names and email addresses. */
async fn result_rows(state: &AppState, attempts: Vec<Attempt>) -> AppResult<Vec<ResultRow>> {
    /* Collect unique student IDs to avoid redundant user lookups. */
    let mut ids: Vec<String> = attempts.iter().map(|a| a.student_id.clone()).collect();
    ids.sort();
    ids.dedup();

    let users = users_repo::names_by_ids(&state.db, &ids).await?;

    Ok(attempts
        .into_iter()
        .map(|a| {
            /* Use the retrieved student details, or default values when unavailable. */
            let (name, email) = users.get(&a.student_id).cloned().unwrap_or_default();

            ResultRow {
                attempt_id: a.id,
                student_id: a.student_id,
                student_name: name,
                student_email: email,
                attempt_no: a.attempt_no,
                score: a.score,
                total_marks: a.total_marks,
                percentage: a.percentage,
                passed: a.passed,
                correct: a.correct,
                incorrect: a.incorrect,
                unanswered: a.unanswered,
                time_taken_secs: a.time_taken_secs,
                submitted_at: a.submitted_at,
                submit_reason: a.submit_reason,
            }
        })
        .collect())
}

/* Retrieves scored attempts for an examination and returns them with examination metadata. */
pub async fn results(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<String>) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;
    let mut attempts = attempts_repo::list_scored_for_exam(&state.db, &id).await?;

    /* Sort attempts by submission timestamp, with the most recent first. */
    attempts.sort_by(|a, b| b.submitted_at.cmp(&a.submitted_at));

    let rows = result_rows(&state, attempts).await?;

    Ok(Json(json!({
        "exam": { "id": exam.id, "title": exam.title, "total_marks": exam.total_marks, "pass_percentage": exam.pass_percentage,
                  "results_released": exam.results_released, "result_visibility": exam.result_visibility },
        "items": rows,
    })))
}

/* FR-51: Exports scored examination results as a downloadable CSV response. */
pub async fn results_export(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let exam = load(&state, &id).await?;
    let attempts = attempts_repo::list_scored_for_exam(&state.db, &id).await?;
    let rows = result_rows(&state, attempts).await?;

    /* Define the CSV columns and initialize the output with its header row. */
    let header: Vec<String> = [
        "student_name", "student_email", "attempt", "score", "total_marks", "percentage", "result",
        "correct", "incorrect", "unanswered", "time_taken_seconds", "submitted_at_utc", "submitted_by",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();

    let mut out = csv_row(&header);
    out.push('\n');

    /* Convert each result record into a CSV row. */
    for r in rows {
        let submitted = r
            .submitted_at
            .and_then(chrono::DateTime::from_timestamp_millis)
            .map(|d| d.to_rfc3339())
            .unwrap_or_default();

        out.push_str(&csv_row(&[
            r.student_name,
            r.student_email,
            r.attempt_no.to_string(),
            r.score.to_string(),
            r.total_marks.to_string(),
            r.percentage.to_string(),
            if r.passed { "pass" } else { "fail" }.to_string(),
            r.correct.to_string(),
            r.incorrect.to_string(),
            r.unanswered.to_string(),
            r.time_taken_secs.to_string(),
            submitted,
            r.submit_reason.unwrap_or_default(),
        ]));

        out.push('\n');
    }

    /* Sanitize the examination title for use in the generated CSV filename. */
    let safe: String = exam.title.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();

    Ok(csv_response(&format!("results_{safe}.csv"), out))
}

/* Computes and returns aggregate examination analytics from scored attempts. */
pub async fn analytics(State(state): State<AppState>, _admin: AdminUser, Path(id): Path<String>) -> AppResult<Json<Value>> {
    let exam = load(&state, &id).await?;
    let attempts = attempts_repo::list_scored_for_exam(&state.db, &id).await?;

    Ok(Json(json!(analytics::compute(&exam, &attempts))))
}

/* Retrieves leaderboard entries after verifying that the examination exists. */
pub async fn leaderboard_handler(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    load(&state, &id).await?;

    Ok(Json(json!({ "items": leaderboard::compute(&state.db, &id).await? })))
}
