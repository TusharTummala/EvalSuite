use super::builder::{build_options, QuestionInput};
use super::repository as repo;
use crate::api::audit;
use crate::api::common::{csv_response, csv_row, paging, ApiJson, Page};
use crate::categories::repository as cat_repo;
use crate::database::{
    collect, contains_ci, new_id, now_ms,
    models::{Category, Difficulty, Question, QuestionKind, Subject},
};
use crate::errors::{AppError, AppResult};
use crate::middleware::auth::AdminUser;
use crate::subjects::repository as subject_repo;
use crate::AppState;
use axum::{
    extract::{Path, Query, State},
    response::{IntoResponse, Response},
    Json,
};
use mongodb::bson::doc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;

// ------------------------------------------------------------- helpers

async fn check_taxonomy(state: &AppState, subject_id: &str, category_id: &Option<String>) -> AppResult<()> {
    subject_repo::find_by_id(&state.db, subject_id).await?.ok_or_else(|| AppError::bad("unknown subject"))?;
    if let Some(cid) = category_id.as_deref().filter(|c| !c.is_empty()) {
        let cat = cat_repo::find_by_id(&state.db, cid).await?.ok_or_else(|| AppError::bad("unknown category"))?;
        if cat.subject_id != subject_id {
            return Err(AppError::bad("the category does not belong to the selected subject"));
        }
    }
    Ok(())
}

fn normalise_category(c: Option<String>) -> Option<String> {
    c.filter(|c| !c.is_empty())
}

// ---------------------------------------------------------------- list

#[derive(Deserialize)]
pub struct ListQuery {
    search: Option<String>,
    subject_id: Option<String>,
    category_id: Option<String>,
    difficulty: Option<String>,
    kind: Option<String>,
    /// `active` (default), `archived` or `all`.
    status: Option<String>,
    sort: Option<String>,
    order: Option<String>,
    page: Option<u64>,
    limit: Option<u64>,
}

fn list_filter(q: &ListQuery) -> mongodb::bson::Document {
    let mut f = doc! {};
    if let Some(s) = q.search.as_deref().filter(|s| !s.trim().is_empty()) {
        f.insert("text", contains_ci(s.trim()));
    }
    for (key, val) in [
        ("subject_id", &q.subject_id),
        ("category_id", &q.category_id),
        ("difficulty", &q.difficulty),
        ("kind", &q.kind),
    ] {
        if let Some(v) = val.as_deref().filter(|v| !v.is_empty()) {
            f.insert(key, v);
        }
    }
    match q.status.as_deref() {
        Some("archived") => f.insert("archived", true),
        Some("all") => None,
        _ => f.insert("archived", false),
    };
    f
}

pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Page<Question>>> {
    let (page, limit, skip) = paging(q.page, q.limit);
    let sort_field = match q.sort.as_deref() {
        Some(f @ ("created_at" | "updated_at" | "marks" | "usage_count" | "text" | "difficulty")) => f,
        _ => "created_at",
    };
    let dir = if q.order.as_deref() == Some("asc") { 1 } else { -1 };
    let (items, total) = repo::list(&state.db, list_filter(&q), doc! {sort_field: dir, "id": 1}, skip, limit).await?;
    Ok(Json(Page { items, total, page, limit }))
}

// ------------------------------------------------------------- CRUD

pub async fn get(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let q = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;
    // FR-18: which examinations include this question?
    let cursor = state
        .db
        .examinations
        .find(doc! {"snapshot.question_id": &id})
        .sort(doc! {"created_at": -1})
        .await?;
    let exams: Vec<Value> = collect(cursor)
        .await?
        .into_iter()
        .map(|e| json!({ "id": e.id, "title": e.title, "status": e.status }))
        .collect();
    Ok(Json(json!({ "question": q, "used_in": exams })))
}

pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(mut input): ApiJson<QuestionInput>,
) -> AppResult<Json<Question>> {
    input.category_id = normalise_category(input.category_id);
    let (options, correct) = build_options(&input)?;
    check_taxonomy(&state, &input.subject_id, &input.category_id).await?;
    let now = now_ms();
    let question = Question {
        id: new_id(),
        kind: input.kind,
        text: input.text.trim().to_string(),
        options,
        correct_option_id: correct,
        explanation: input.explanation.trim().to_string(),
        subject_id: input.subject_id,
        category_id: input.category_id,
        difficulty: input.difficulty,
        marks: input.marks,
        negative_marks: input.negative_marks,
        archived: false,
        usage_count: 0,
        created_by: admin.id.clone(),
        created_at: now,
        updated_at: now,
    };
    repo::insert(&state.db, &question).await?;
    audit::record(&state.db, &admin, "question.create", "question", &question.id, json!({})).await;
    Ok(Json(question))
}

/// FR-10: edit. Editing never alters already-published examinations (they hold snapshots).
pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(mut input): ApiJson<QuestionInput>,
) -> AppResult<Json<Question>> {
    let existing = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;
    input.category_id = normalise_category(input.category_id);
    let (options, correct) = build_options(&input)?;
    check_taxonomy(&state, &input.subject_id, &input.category_id).await?;
    let question = Question {
        kind: input.kind,
        text: input.text.trim().to_string(),
        options,
        correct_option_id: correct,
        explanation: input.explanation.trim().to_string(),
        subject_id: input.subject_id,
        category_id: input.category_id,
        difficulty: input.difficulty,
        marks: input.marks,
        negative_marks: input.negative_marks,
        updated_at: now_ms(),
        ..existing
    };
    repo::replace(&state.db, &question).await?;
    audit::record(&state.db, &admin, "question.update", "question", &id, json!({})).await;
    Ok(Json(question))
}

pub async fn archive(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;
    repo::set_archived(&state.db, &id, true, now_ms()).await?;
    audit::record(&state.db, &admin, "question.archive", "question", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

pub async fn restore(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;
    repo::set_archived(&state.db, &id, false, now_ms()).await?;
    audit::record(&state.db, &admin, "question.restore", "question", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

/// Hard delete is only allowed for questions that were never used in an examination.
pub async fn delete(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let q = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;
    let in_exams = state.db.examinations.count_documents(doc! {"snapshot.question_id": &id}).await?;
    let in_drafts = state.db.examinations.count_documents(doc! {"draft_question_ids": &id}).await?;
    if q.usage_count > 0 || in_exams > 0 || in_drafts > 0 {
        return Err(AppError::conflict("this question is referenced by an examination; archive it instead"));
    }
    repo::delete(&state.db, &id).await?;
    audit::record(&state.db, &admin, "question.delete", "question", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}

// ------------------------------------------------------ import / export

/// A flat, spreadsheet-friendly representation used for both import and export.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ImportRow {
    pub kind: Option<String>,
    pub text: String,
    #[serde(default)]
    pub options: Vec<String>,
    /// MCQ: 1-based option number. True/False: `true` or `false`.
    pub correct: String,
    pub subject: String,
    pub category: Option<String>,
    pub difficulty: Option<String>,
    pub marks: Option<f64>,
    pub negative_marks: Option<f64>,
    pub explanation: Option<String>,
}

#[derive(Deserialize)]
pub struct ImportRequest {
    items: Vec<ImportRow>,
}

#[derive(Serialize)]
struct ImportFailure {
    row: usize,
    error: String,
}

struct Taxonomy {
    subjects: HashMap<String, Subject>,
    categories: HashMap<(String, String), Category>,
}

fn row_to_input(row: &ImportRow, subject_id: String, category_id: Option<String>) -> AppResult<QuestionInput> {
    let kind = match row.kind.as_deref().map(|k| k.trim().to_lowercase()).as_deref() {
        None | Some("") | Some("mcq") => QuestionKind::Mcq,
        Some("true_false") | Some("truefalse") | Some("true/false") | Some("tf") => QuestionKind::TrueFalse,
        Some(other) => return Err(AppError::BadRequest(format!("unknown question kind '{other}'"))),
    };
    let difficulty = match row.difficulty.as_deref().map(|d| d.trim().to_lowercase()).as_deref() {
        None | Some("") | Some("medium") => Difficulty::Medium,
        Some("easy") => Difficulty::Easy,
        Some("hard") => Difficulty::Hard,
        Some(other) => return Err(AppError::BadRequest(format!("unknown difficulty '{other}'"))),
    };
    let correct = row.correct.trim().to_lowercase();
    let (correct_index, correct_answer) = match kind {
        QuestionKind::Mcq => {
            let n: usize = correct
                .parse()
                .map_err(|_| AppError::bad("'correct' must be the 1-based number of the correct option"))?;
            (n.checked_sub(1), None)
        }
        QuestionKind::TrueFalse => match correct.as_str() {
            "true" | "t" | "yes" => (None, Some(true)),
            "false" | "f" | "no" => (None, Some(false)),
            _ => return Err(AppError::bad("'correct' must be true or false")),
        },
    };
    Ok(QuestionInput {
        kind,
        text: row.text.clone(),
        options: row.options.iter().filter(|o| !o.trim().is_empty()).cloned().collect(),
        correct_index,
        correct_answer,
        explanation: row.explanation.clone().unwrap_or_default(),
        subject_id,
        category_id,
        difficulty,
        marks: row.marks.unwrap_or(1.0),
        negative_marks: row.negative_marks.unwrap_or(0.0),
    })
}

/// FR-17: bulk import. Subjects and categories are created on demand (matched by name).
pub async fn import(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(req): ApiJson<ImportRequest>,
) -> AppResult<Json<Value>> {
    if req.items.is_empty() {
        return Err(AppError::bad("nothing to import"));
    }
    if req.items.len() > 1000 {
        return Err(AppError::bad("at most 1000 questions can be imported at once"));
    }
    let mut tax = Taxonomy { subjects: HashMap::new(), categories: HashMap::new() };
    let mut imported = 0usize;
    let mut failures: Vec<ImportFailure> = vec![];

    for (i, row) in req.items.iter().enumerate() {
        let row_no = i + 1;
        let result: AppResult<()> = async {
            let subject_name = row.subject.trim();
            if subject_name.is_empty() {
                return Err(AppError::bad("subject is required"));
            }
            let key = subject_name.to_lowercase();
            if !tax.subjects.contains_key(&key) {
                let subject = match subject_repo::find_by_name_ci(&state.db, subject_name).await? {
                    Some(s) => s,
                    None => {
                        let s = Subject {
                            id: new_id(),
                            name: subject_name.to_string(),
                            description: String::new(),
                            created_at: now_ms(),
                        };
                        subject_repo::insert(&state.db, &s).await?;
                        s
                    }
                };
                tax.subjects.insert(key.clone(), subject);
            }
            let subject_id = tax.subjects[&key].id.clone();

            let mut category_id = None;
            if let Some(cname) = row.category.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
                let ckey = (subject_id.clone(), cname.to_lowercase());
                if !tax.categories.contains_key(&ckey) {
                    let cat = match cat_repo::find_by_name_ci(&state.db, &subject_id, cname).await? {
                        Some(c) => c,
                        None => {
                            let c = Category {
                                id: new_id(),
                                subject_id: subject_id.clone(),
                                name: cname.to_string(),
                                created_at: now_ms(),
                            };
                            cat_repo::insert(&state.db, &c).await?;
                            c
                        }
                    };
                    tax.categories.insert(ckey.clone(), cat);
                }
                category_id = Some(tax.categories[&ckey].id.clone());
            }

            let input = row_to_input(row, subject_id, category_id)?;
            let (options, correct) = build_options(&input)?;
            let now = now_ms();
            repo::insert(
                &state.db,
                &Question {
                    id: new_id(),
                    kind: input.kind,
                    text: input.text.trim().to_string(),
                    options,
                    correct_option_id: correct,
                    explanation: input.explanation.trim().to_string(),
                    subject_id: input.subject_id,
                    category_id: input.category_id,
                    difficulty: input.difficulty,
                    marks: input.marks,
                    negative_marks: input.negative_marks,
                    archived: false,
                    usage_count: 0,
                    created_by: admin.id.clone(),
                    created_at: now,
                    updated_at: now,
                },
            )
            .await?;
            Ok(())
        }
        .await;
        match result {
            Ok(()) => imported += 1,
            Err(e) => failures.push(ImportFailure { row: row_no, error: e.to_string() }),
        }
    }
    audit::record(
        &state.db,
        &admin,
        "question.import",
        "question",
        "bulk",
        json!({ "imported": imported, "failed": failures.len() }),
    )
    .await;
    Ok(Json(json!({ "imported": imported, "failed": failures })))
}

#[derive(Deserialize)]
pub struct ExportQuery {
    format: Option<String>,
    subject_id: Option<String>,
    status: Option<String>,
}

/// FR-17: bulk export as CSV (default) or JSON. The output can be re-imported unchanged.
pub async fn export(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ExportQuery>,
) -> AppResult<Response> {
    let filter = list_filter(&ListQuery {
        search: None,
        subject_id: q.subject_id,
        category_id: None,
        difficulty: None,
        kind: None,
        status: q.status,
        sort: None,
        order: None,
        page: None,
        limit: None,
    });
    let questions = repo::all_matching(&state.db, filter).await?;
    let subjects: HashMap<String, String> =
        subject_repo::list(&state.db).await?.into_iter().map(|s| (s.id, s.name)).collect();
    let categories: HashMap<String, String> =
        cat_repo::list(&state.db, None).await?.into_iter().map(|c| (c.id, c.name)).collect();

    let rows: Vec<ImportRow> = questions
        .iter()
        .map(|q| {
            let correct = match q.kind {
                QuestionKind::TrueFalse => q.correct_option_id.clone(),
                QuestionKind::Mcq => q
                    .options
                    .iter()
                    .position(|o| o.id == q.correct_option_id)
                    .map(|i| (i + 1).to_string())
                    .unwrap_or_default(),
            };
            ImportRow {
                kind: Some(match q.kind {
                    QuestionKind::Mcq => "mcq".into(),
                    QuestionKind::TrueFalse => "true_false".into(),
                }),
                text: q.text.clone(),
                options: if q.kind == QuestionKind::Mcq { q.options.iter().map(|o| o.text.clone()).collect() } else { vec![] },
                correct,
                subject: subjects.get(&q.subject_id).cloned().unwrap_or_default(),
                category: q.category_id.as_ref().and_then(|c| categories.get(c).cloned()),
                difficulty: Some(q.difficulty.as_str().into()),
                marks: Some(q.marks),
                negative_marks: Some(q.negative_marks),
                explanation: Some(q.explanation.clone()),
            }
        })
        .collect();

    if q.format.as_deref() == Some("json") {
        let body = serde_json::to_string_pretty(&rows).map_err(|e| AppError::Internal(e.to_string()))?;
        return Ok((
            [
                (axum::http::header::CONTENT_TYPE, "application/json".to_string()),
                (axum::http::header::CONTENT_DISPOSITION, "attachment; filename=\"questions.json\"".to_string()),
            ],
            body,
        )
            .into_response());
    }

    let mut out = String::new();
    let mut header: Vec<String> = vec!["kind".into(), "text".into()];
    header.extend((1..=6).map(|i| format!("option_{i}")));
    header.extend(
        ["correct", "subject", "category", "difficulty", "marks", "negative_marks", "explanation"]
            .into_iter()
            .map(String::from),
    );
    out.push_str(&csv_row(&header));
    out.push('\n');
    for r in &rows {
        let mut cells = vec![r.kind.clone().unwrap_or_default(), r.text.clone()];
        for i in 0..6 {
            cells.push(r.options.get(i).cloned().unwrap_or_default());
        }
        cells.push(r.correct.clone());
        cells.push(r.subject.clone());
        cells.push(r.category.clone().unwrap_or_default());
        cells.push(r.difficulty.clone().unwrap_or_default());
        cells.push(r.marks.map(|m| m.to_string()).unwrap_or_default());
        cells.push(r.negative_marks.map(|m| m.to_string()).unwrap_or_default());
        cells.push(r.explanation.clone().unwrap_or_default());
        out.push_str(&csv_row(&cells));
        out.push('\n');
    }
    Ok(csv_response("questions.csv", out))
}
