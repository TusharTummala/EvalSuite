
/*
 =============================================================================
 Student Examination API
 =============================================================================

 Implements the student-facing examination endpoints for browsing
 examinations, managing attempts, submitting answers, and viewing results.

 Responsibilities:
   - List published examinations available to the authenticated student.
   - Provide examination details, instructions, and attempt history.
   - Start or resume examination attempts.
   - Load and validate student-owned examination attempts.
   - Save, clear, and flag answers for review.
   - Submit attempts and retrieve scored results.
   - Provide examination history and leaderboards.
   - Calculate performance analytics across visible results.
   - Enforce examination eligibility and result visibility rules.

 =============================================================================
*/

use super::repository as repo;
use super::service::{self, GRACE_MS};
use super::view::{attempt_view, result_view, AttemptView, ResultView};
use crate::api::common::{round2, ApiJson};
use crate::database::{
    models::{AnswerState, AttemptStatus, Exam},
    now_ms,
};
use crate::errors::{AppError, AppResult};
use crate::examinations::{repository as exam_repo, rules};
use crate::leaderboard;
use crate::middleware::auth::StudentUser;
use crate::AppState;
use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

/*
 Loads an examination and verifies that it is published and available
 to the specified student according to the examination eligibility rules.
*/
async fn load_visible_exam(state: &AppState, id: &str, student_id: &str) -> AppResult<Exam> {
    let exam = exam_repo::find_by_id(&state.db, id).await?;
    exam.filter(|e| {
        e.status == crate::database::models::ExamStatus::Published && rules::is_eligible(e, student_id)
    })
    .ok_or_else(|| AppError::not_found("examination"))
}

/*
 Represents an examination in the student-facing examination catalogue.

 Includes examination configuration, attempt usage, availability,
 active attempt information, and result visibility where permitted.
*/
#[derive(Serialize)]
struct StudentExamItem {
    id: String,
    title: String,
    description: String,
    start_at: i64,
    end_at: i64,
    duration_minutes: i64,
    question_count: usize,
    total_marks: f64,
    pass_percentage: f64,
    max_attempts: i64,
    attempts_used: usize,
    phase: &'static str,
    active_attempt_id: Option<String>,
    can_start: bool,
    subjects: Vec<String>,
    best_percentage: Option<f64>,
}

/*
 Builds the student-facing representation of an examination.

 Derives its current phase, active attempt, attempt count, subject list,
 best scored percentage, and whether another attempt can be started.
*/
fn item_for(exam: &Exam, attempts: &[crate::database::models::Attempt], now: i64) -> StudentExamItem {
    let phase = rules::phase(exam, now);
    let active = attempts.iter().find(|a| a.status == AttemptStatus::InProgress && now <= a.deadline_at);
    let used = attempts.len();
    let mut subjects: Vec<String> = exam.snapshot.iter().map(|q| q.subject_name.clone()).collect();
    subjects.sort();
    subjects.dedup();
    let best = attempts.iter().filter(|a| a.scored).map(|a| a.percentage).fold(None, |m: Option<f64>, p| Some(m.map_or(p, |m| m.max(p))));
    StudentExamItem {
        id: exam.id.clone(),
        title: exam.title.clone(),
        description: exam.description.clone(),
        start_at: exam.start_at,
        end_at: exam.end_at,
        duration_minutes: exam.duration_minutes,
        question_count: exam.snapshot.len(),
        total_marks: exam.total_marks,
        pass_percentage: exam.pass_percentage,
        max_attempts: exam.max_attempts,
        attempts_used: used,
        phase,
        active_attempt_id: active.map(|a| a.id.clone()),
        can_start: active.is_some() || (phase == "open" && (used as i64) < exam.max_attempts),
        subjects,
        // Only reveal scores when the result rules allow it.
        best_percentage: if rules::result_visible(exam, now, attempts.iter().any(|a| a.status == AttemptStatus::Submitted)) { best } else { None },
    }
}

/// FR-33: examinations the student may see.

/*
 Lists published examinations available to the authenticated student.

 Groups the student's attempts by examination and returns each examination
 with its current availability, attempt usage, and permitted score information.
*/
pub async fn list_exams(State(state): State<AppState>, StudentUser(me): StudentUser) -> AppResult<Json<Value>> {
    let exams = exam_repo::list_published_for_student(&state.db, &me.id).await?;
    let attempts = repo::list_for_student(&state.db, &me.id).await?;
    let mut by_exam: HashMap<String, Vec<crate::database::models::Attempt>> = HashMap::new();
    for a in attempts {
        by_exam.entry(a.exam_id.clone()).or_default().push(a);
    }
    let now = now_ms();
    let items: Vec<StudentExamItem> =
        exams.iter().map(|e| item_for(e, by_exam.get(&e.id).map(Vec::as_slice).unwrap_or(&[]), now)).collect();
    Ok(Json(json!({ "items": items })))
}

/// FR-34: examination details and instructions (no questions).

/*
 Returns examination details and instructions without exposing the questions.

 Includes the student's attempt history and examination settings relevant
 to the examination instructions and result visibility.
*/
pub async fn get_exam(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load_visible_exam(&state, &id, &me.id).await?;
    let attempts = repo::list_for_student_exam(&state.db, &me.id, &id).await?;
    let now = now_ms();
    let item = item_for(&exam, &attempts, now);
    let history: Vec<Value> = attempts
        .iter()
        .map(|a| json!({ "id": a.id, "attempt_no": a.attempt_no, "status": a.status, "started_at": a.started_at, "submitted_at": a.submitted_at }))
        .collect();
    Ok(Json(json!({
        "exam": item,
        "instructions": exam.instructions,
        "negative_marking": exam.snapshot.iter().any(|q| q.negative_marks > 0.0),
        "result_visibility": exam.result_visibility,
        "attempts": history,
    })))
}

/// FR-35 / FR-43: start an examination, or resume the in-progress attempt.

/*
 Starts a new examination attempt or resumes an existing in-progress attempt.

 Delegates attempt creation, eligibility enforcement, and resume handling
 to the examination attempt service.
*/
pub async fn start(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load_visible_exam(&state, &id, &me.id).await?;
    let (attempt, resumed) = service::start(&state.db, &exam, &me.id).await?;
    Ok(Json(json!({ "attempt_id": attempt.id, "resumed": resumed })))
}

/*
 Loads an examination attempt belonging to the specified student.

 Automatically finalizes an in-progress attempt once its deadline and
 configured grace period have elapsed.
*/
async fn load_attempt(state: &AppState, id: &str, student_id: &str) -> AppResult<crate::database::models::Attempt> {
    let attempt = repo::find_by_id(&state.db, id)
        .await?
        .filter(|a| a.student_id == student_id)
        .ok_or_else(|| AppError::not_found("attempt"))?;
    if attempt.status == AttemptStatus::InProgress && now_ms() >= attempt.deadline_at + GRACE_MS {
        return service::finalize(&state.db, id).await;
    }
    Ok(attempt)
}

/*
 Retrieves the current state of a student's examination attempt.

 Returns the attempt view while it is in progress, or a submitted status
 once the attempt has been finalized.
*/
pub async fn get_attempt(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let attempt = load_attempt(&state, &id, &me.id).await?;
    if attempt.status != AttemptStatus::InProgress {
        return Ok(Json(json!({ "status": "submitted", "attempt_id": attempt.id })));
    }
    let exam = exam_repo::find_by_id(&state.db, &attempt.exam_id).await?.ok_or_else(|| AppError::not_found("examination"))?;
    let view: AttemptView = attempt_view(&exam, &attempt, now_ms());
    Ok(Json(json!({ "status": "in_progress", "attempt": view })))
}

/*
 Represents the answer update submitted by a student.

 A missing or null selected option clears the current selection.
 The review flag is optional and preserves its previous value when omitted.
*/
#[derive(Deserialize)]
pub struct SaveAnswer {
    /// `null` clears the selection (FR-38).
    selected_option_id: Option<String>,
    marked_for_review: Option<bool>,
}

/// FR-37 / FR-38 / FR-39: autosave an answer, clear it, or flag it for review.

/*
 Saves or updates an answer for a question in an active examination attempt.

 Verifies attempt ownership, submission status, question membership, and
 selected option validity before persisting the answer state.
*/
pub async fn save_answer(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path((id, question_id)): Path<(String, String)>,
    ApiJson(req): ApiJson<SaveAnswer>,
) -> AppResult<Json<Value>> {
    let attempt = load_attempt(&state, &id, &me.id).await?;
    if attempt.status != AttemptStatus::InProgress || now_ms() > attempt.deadline_at + GRACE_MS {
        return Err(AppError::conflict("this attempt has already been submitted"));
    }
    let exam = exam_repo::find_by_id(&state.db, &attempt.exam_id).await?.ok_or_else(|| AppError::not_found("examination"))?;
    let question = exam
        .snapshot
        .iter()
        .find(|q| q.question_id == question_id)
        .ok_or_else(|| AppError::not_found("question"))?;
    if let Some(sel) = &req.selected_option_id {
        if !question.options.iter().any(|o| &o.id == sel) {
            return Err(AppError::bad("unknown option"));
        }
    }
    let previous = attempt.answers.get(&question_id).cloned().unwrap_or_default();
    let state_doc = AnswerState {
        selected_option_id: req.selected_option_id,
        marked_for_review: req.marked_for_review.unwrap_or(previous.marked_for_review),
        updated_at: now_ms(),
    };
    if !repo::save_answer(&state.db, &id, &me.id, &question_id, &state_doc).await? {
        return Err(AppError::conflict("this attempt has already been submitted"));
    }
    Ok(Json(json!({ "ok": true, "saved_at": state_doc.updated_at })))
}

/// FR-41 / FR-42: submit. Safe to call repeatedly; only the first call scores the attempt.

/*
 Submits and finalizes an examination attempt.

 Checks that the attempt belongs to the authenticated student before
 delegating finalization and scoring to the attempt service.
*/
pub async fn submit(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id).await?.filter(|a| a.student_id == me.id).ok_or_else(|| AppError::not_found("attempt"))?;
    let attempt = service::finalize(&state.db, &id).await?;
    Ok(Json(json!({ "ok": true, "attempt_id": attempt.id, "submit_reason": attempt.submit_reason })))
}

/*
 Represents one examination attempt in the student's history.

 Includes attempt status and timestamps, along with score information
 only when the examination's result visibility rules permit disclosure.
*/
#[derive(Serialize)]
struct HistoryItem {
    attempt_id: String,
    exam_id: String,
    exam_title: String,
    attempt_no: i64,
    status: AttemptStatus,
    started_at: i64,
    submitted_at: Option<i64>,
    result_visible: bool,
    score: Option<f64>,
    total_marks: Option<f64>,
    percentage: Option<f64>,
    passed: Option<bool>,
}

/// FR-48: examination history.

/*
 Retrieves the authenticated student's examination history.

 Resolves examination metadata and applies result visibility rules before
 including score-related fields in each history item.
*/
pub async fn history(State(state): State<AppState>, StudentUser(me): StudentUser) -> AppResult<Json<Value>> {
    let attempts = repo::list_for_student(&state.db, &me.id).await?;
    let mut exam_ids: Vec<String> = attempts.iter().map(|a| a.exam_id.clone()).collect();
    exam_ids.sort();
    exam_ids.dedup();
    let exams: HashMap<String, Exam> =
        exam_repo::find_many(&state.db, &exam_ids).await?.into_iter().map(|e| (e.id.clone(), e)).collect();
    let now = now_ms();
    let items: Vec<HistoryItem> = attempts
        .iter()
        .filter_map(|a| {
            let exam = exams.get(&a.exam_id)?;
            let visible = rules::result_visible(exam, now, a.status == AttemptStatus::Submitted && a.scored);
            Some(HistoryItem {
                attempt_id: a.id.clone(),
                exam_id: a.exam_id.clone(),
                exam_title: exam.title.clone(),
                attempt_no: a.attempt_no,
                status: a.status,
                started_at: a.started_at,
                submitted_at: a.submitted_at,
                result_visible: visible,
                score: visible.then_some(a.score),
                total_marks: visible.then_some(a.total_marks),
                percentage: visible.then_some(a.percentage),
                passed: visible.then_some(a.passed),
            })
        })
        .collect();
    Ok(Json(json!({ "items": items })))
}

/// FR-47: result of one attempt.

/*
 Retrieves the result of a student's examination attempt.

 Rejects attempts that are still in progress, finalizes unscored attempts,
 and returns the result view according to the examination's visibility rules.
*/
pub async fn result(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<ResultView>> {
    let attempt = load_attempt(&state, &id, &me.id).await?;
    if attempt.status == AttemptStatus::InProgress {
        return Err(AppError::conflict("this attempt is still in progress"));
    }
    let attempt = if attempt.scored { attempt } else { service::finalize(&state.db, &id).await? };
    let exam = exam_repo::find_by_id(&state.db, &attempt.exam_id).await?.ok_or_else(|| AppError::not_found("examination"))?;
    Ok(Json(result_view(&exam, &attempt, now_ms(), true)))
}

/// FR-49: leaderboard, visible under the same rule as results.

/*
 Returns the leaderboard for a published examination when its results
 are visible to the student.

 Includes the top entries and the authenticated student's own position.
*/
pub async fn leaderboard(
    State(state): State<AppState>,
    StudentUser(me): StudentUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let exam = load_visible_exam(&state, &id, &me.id).await?;
    let mine = repo::list_for_student_exam(&state.db, &me.id, &id).await?;
    let submitted = mine.iter().any(|a| a.status == AttemptStatus::Submitted && a.scored);
    if !rules::result_visible(&exam, now_ms(), submitted) {
        return Ok(Json(json!({ "visible": false, "items": [], "me": null })));
    }
    let rows = leaderboard::compute(&state.db, &id).await?;
    let my_row = rows.iter().find(|r| r.student_id == me.id).cloned();
    let top: Vec<_> = rows.into_iter().take(20).collect();
    Ok(Json(json!({ "visible": true, "items": top, "me": my_row })))
}

/*
 Represents one point in the student's examination performance trend.

 Records the examination, percentage, pass status, and submission time.
*/
#[derive(Serialize)]
struct TrendPoint {
    attempt_id: String,
    exam_title: String,
    percentage: f64,
    passed: bool,
    submitted_at: i64,
}

/*
 Aggregates the student's examination performance for one subject.

 Tracks correct, incorrect, and unanswered questions, along with
 the calculated accuracy percentage.
*/
#[derive(Serialize)]
struct SubjectPerformance {
    subject_id: String,
    subject_name: String,
    correct: i64,
    incorrect: i64,
    unanswered: i64,
    accuracy: f64,
}

/// FR-50: performance analytics across all visible results.

/*
 Calculates performance analytics across the student's visible results.

 Aggregates completion statistics, score trends, pass rate, time spent,
 and subject-level accuracy without including hidden results.
*/
pub async fn analytics(State(state): State<AppState>, StudentUser(me): StudentUser) -> AppResult<Json<Value>> {
    let attempts = repo::list_for_student(&state.db, &me.id).await?;
    let mut exam_ids: Vec<String> = attempts.iter().map(|a| a.exam_id.clone()).collect();
    exam_ids.sort();
    exam_ids.dedup();
    let exams: HashMap<String, Exam> =
        exam_repo::find_many(&state.db, &exam_ids).await?.into_iter().map(|e| (e.id.clone(), e)).collect();
    let now = now_ms();

    let mut counted: Vec<&crate::database::models::Attempt> = attempts
        .iter()
        .filter(|a| {
            a.status == AttemptStatus::Submitted
                && a.scored
                && exams.get(&a.exam_id).map(|e| rules::result_visible(e, now, true)).unwrap_or(false)
        })
        .collect();
    counted.sort_by_key(|a| a.submitted_at);

    let n = counted.len();
    let nf = n.max(1) as f64;
    let mut subjects: Vec<SubjectPerformance> = vec![];
    let mut idx: HashMap<String, usize> = HashMap::new();
    for a in &counted {
        for s in &a.subject_stats {
            let i = *idx.entry(s.subject_id.clone()).or_insert_with(|| {
                subjects.push(SubjectPerformance {
                    subject_id: s.subject_id.clone(),
                    subject_name: s.subject_name.clone(),
                    correct: 0,
                    incorrect: 0,
                    unanswered: 0,
                    accuracy: 0.0,
                });
                subjects.len() - 1
            });
            subjects[i].correct += s.correct;
            subjects[i].incorrect += s.incorrect;
            subjects[i].unanswered += s.unanswered;
        }
    }
    for s in &mut subjects {
        let total = s.correct + s.incorrect + s.unanswered;
        s.accuracy = if total > 0 { round2(s.correct as f64 * 100.0 / total as f64) } else { 0.0 };
    }
    let trend: Vec<TrendPoint> = counted
        .iter()
        .rev()
        .take(20)
        .rev()
        .map(|a| TrendPoint {
            attempt_id: a.id.clone(),
            exam_title: exams.get(&a.exam_id).map(|e| e.title.clone()).unwrap_or_default(),
            percentage: a.percentage,
            passed: a.passed,
            submitted_at: a.submitted_at.unwrap_or(0),
        })
        .collect();

    Ok(Json(json!({
        "attempts_completed": n,
        "average_percentage": if n > 0 { round2(counted.iter().map(|a| a.percentage).sum::<f64>() / nf) } else { 0.0 },
        "best_percentage": counted.iter().map(|a| a.percentage).fold(0.0, f64::max),
        "pass_rate": if n > 0 { round2(counted.iter().filter(|a| a.passed).count() as f64 * 100.0 / nf) } else { 0.0 },
        "total_time_secs": counted.iter().map(|a| a.time_taken_secs).sum::<i64>(),
        "trend": trend,
        "subjects": subjects,
    })))
}
