/*
============================================================================
Question Bank Handlers
============================================================================

Provides administrative HTTP handlers for managing the question bank.

Responsibilities:
  - Validate subject and category associations.
  - List and filter questions with pagination and sorting.
  - Retrieve question details and examination references.
  - Create, update, archive, restore, and delete questions.
  - Prevent deletion of questions referenced by examinations.
  - Import questions in bulk with automatic taxonomy resolution.
  - Export questions in CSV or JSON format.
  - Record administrative operations in the audit log.

============================================================================
*/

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

/*
============================================================================
Question Validation Helpers
============================================================================
*/

/* Verifies that the selected subject exists and that an optional category
   belongs to that subject. Rejects unknown or mismatched taxonomy references. */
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

/* Converts an empty category ID into None so that questions without
   a selected category are stored consistently. */
fn normalise_category(c: Option<String>) -> Option<String> {
    c.filter(|c| !c.is_empty())
}

/*
============================================================================
Question Listing
============================================================================
*/

/* Query parameters supported by the administrative question listing endpoint.
   Includes text search, taxonomy filters, status, sorting, and pagination. */
#[derive(Deserialize)]
pub struct ListQuery {
    search: Option<String>,
    subject_id: Option<String>,
    category_id: Option<String>,
    difficulty: Option<String>,
    kind: Option<String>,
    /* Supports active questions by default, archived questions, or all questions. */
    status: Option<String>,
    sort: Option<String>,
    order: Option<String>,
    page: Option<u64>,
    limit: Option<u64>,
}

/* Builds a MongoDB filter from the supplied question listing parameters.
   Applies case-insensitive text matching, optional field filters, and
   the requested archive status. */
fn list_filter(q: &ListQuery) -> mongodb::bson::Document {
    let mut f = doc! {};

    /* Apply text search only when a non-empty search term is supplied. */
    if let Some(s) = q.search.as_deref().filter(|s| !s.trim().is_empty()) {
        f.insert("text", contains_ci(s.trim()));
    }

    /* Add exact-match filters for the supported question attributes. */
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

    /* Apply archive filtering. An unspecified or unrecognized status
       defaults to active questions. */
    match q.status.as_deref() {
        Some("archived") => f.insert("archived", true),
        Some("all") => None,
        _ => f.insert("archived", false),
    };

    f
}

/* Lists questions for administrators with filtering, sorting, and pagination.
   Restricts sortable fields to an explicit allowlist and returns the page
   together with the total number of matching records. */
pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Page<Question>>> {
    /* Resolve pagination parameters and the corresponding database offset. */
    let (page, limit, skip) = paging(q.page, q.limit);

    /* Restrict sorting to supported question fields. */
    let sort_field = match q.sort.as_deref() {
        Some(f @ ("created_at" | "updated_at" | "marks" | "usage_count" | "text" | "difficulty")) => f,
        _ => "created_at",
    };

    /* Use ascending order only when explicitly requested; otherwise sort descending. */
    let dir = if q.order.as_deref() == Some("asc") { 1 } else { -1 };

    let (items, total) = repo::list(&state.db, list_filter(&q), doc! {sort_field: dir, "id": 1}, skip, limit).await?;

    Ok(Json(Page { items, total, page, limit }))
}

/*
============================================================================
Question CRUD Operations
============================================================================
*/

/* Retrieves a question by ID and identifies examinations whose published
   snapshots reference that question. Returns the question and its
   examination references in a combined JSON response. */
pub async fn get(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let q = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;

    // FR-18: which examinations include this question?
    /* Find examinations whose stored paper snapshots contain the question. */
    let cursor = state
        .db
        .examinations
        .find(doc! {"snapshot.question_id": &id})
        .sort(doc! {"created_at": -1})
        .await?;

    /* Convert matching examination records into compact reference objects. */
    let exams: Vec<Value> = collect(cursor)
        .await?
        .into_iter()
        .map(|e| json!({ "id": e.id, "title": e.title, "status": e.status }))
        .collect();

    Ok(Json(json!({ "question": q, "used_in": exams })))
}

/* Creates a new question after validating its content, options, subject,
   and category. Initializes usage and archive fields, persists the record,
   and records the creation in the audit log. */
pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(mut input): ApiJson<QuestionInput>,
) -> AppResult<Json<Question>> {
    /* Normalize the optional category before validation. */
    input.category_id = normalise_category(input.category_id);

    /* Validate question content and construct its stored options. */
    let (options, correct) = build_options(&input)?;

    /* Verify that the selected subject and category exist and are related. */
    check_taxonomy(&state, &input.subject_id, &input.category_id).await?;

    let now = now_ms();

    /* Construct the question record with its validated content and metadata. */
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

    /* Record the successful question creation in the audit log. */
    audit::record(&state.db, &admin, "question.create", "question", &question.id, json!({})).await;

    Ok(Json(question))
}

/// FR-10: edit. Editing never alters already-published examinations (they hold snapshots).
/* Updates an existing question after validating the replacement content
   and taxonomy references. Existing fields not explicitly replaced are
   preserved through struct update syntax. Published examination snapshots
   remain independent of subsequent question-bank changes. */
pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(mut input): ApiJson<QuestionInput>,
) -> AppResult<Json<Question>> {
    /* Require the question to exist before applying changes. */
    let existing = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;

    input.category_id = normalise_category(input.category_id);

    /* Validate the replacement content and construct the updated options. */
    let (options, correct) = build_options(&input)?;

    /* Ensure the updated taxonomy references are valid. */
    check_taxonomy(&state, &input.subject_id, &input.category_id).await?;

    /* Construct the updated record while retaining fields not explicitly
       replaced, including identity, creator, creation time, usage count,
       and archive state. */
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

    /* Record the successful question update in the audit log. */
    audit::record(&state.db, &admin, "question.update", "question", &id, json!({})).await;

    Ok(Json(question))
}

/* Archives an existing question without permanently deleting it.
   Requires the question to exist, updates its archive state, and records
   the operation in the audit log. */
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

/* Restores an existing archived question by clearing its archive flag.
   Requires the question to exist and records the operation in the audit log. */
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
/* Permanently deletes a question only when it has no recorded usage and
   is not referenced by either a published examination snapshot or a draft
   question selection. Referenced questions must be archived instead. */
pub async fn delete(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    let q = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("question"))?;

    /* Check both published snapshots and draft question selections. */
    let in_exams = state.db.examinations.count_documents(doc! {"snapshot.question_id": &id}).await?;
    let in_drafts = state.db.examinations.count_documents(doc! {"draft_question_ids": &id}).await?;

    /* Reject deletion when any usage or examination reference exists. */
    if q.usage_count > 0 || in_exams > 0 || in_drafts > 0 {
        return Err(AppError::conflict("this question is referenced by an examination; archive it instead"));
    }

    repo::delete(&state.db, &id).await?;

    /* Record the successful permanent deletion in the audit log. */
    audit::record(&state.db, &admin, "question.delete", "question", &id, json!({})).await;

    Ok(Json(json!({ "ok": true })))
}

/*
============================================================================
Question Import and Export
============================================================================
*/

/* Flat, spreadsheet-friendly question representation shared by import
   and export operations. Fields support both MCQ and True/False questions. */
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ImportRow {
    pub kind: Option<String>,
    pub text: String,
    #[serde(default)]
    pub options: Vec<String>,
    /* MCQ: one-based correct option number. True/False: "true" or "false". */
    pub correct: String,
    pub subject: String,
    pub category: Option<String>,
    pub difficulty: Option<String>,
    pub marks: Option<f64>,
    pub negative_marks: Option<f64>,
    pub explanation: Option<String>,
}

/* Request body containing the collection of question rows to import. */
#[derive(Deserialize)]
pub struct ImportRequest {
    items: Vec<ImportRow>,
}

/* Describes an individual import failure using its one-based input row number. */
#[derive(Serialize)]
struct ImportFailure {
    row: usize,
    error: String,
}

/* Per-import taxonomy cache used to avoid repeatedly resolving the same
   subject and category names while processing multiple rows. */
struct Taxonomy {
    subjects: HashMap<String, Subject>,
    categories: HashMap<(String, String), Category>,
}

/* Converts a spreadsheet-friendly import row into the internal question
   input representation. Resolves question kind, difficulty, correct-answer
   format, and optional scoring fields. */
fn row_to_input(row: &ImportRow, subject_id: String, category_id: Option<String>) -> AppResult<QuestionInput> {
    /* Interpret supported question-kind aliases.
       Missing or empty values default to MCQ. */
    let kind = match row.kind.as_deref().map(|k| k.trim().to_lowercase()).as_deref() {
        None | Some("") | Some("mcq") => QuestionKind::Mcq,
        Some("true_false") | Some("truefalse") | Some("true/false") | Some("tf") => QuestionKind::TrueFalse,
        Some(other) => return Err(AppError::BadRequest(format!("unknown question kind '{other}'"))),
    };

    /* Interpret difficulty values, defaulting missing or empty values to Medium. */
    let difficulty = match row.difficulty.as_deref().map(|d| d.trim().to_lowercase()).as_deref() {
        None | Some("") | Some("medium") => Difficulty::Medium,
        Some("easy") => Difficulty::Easy,
        Some("hard") => Difficulty::Hard,
        Some(other) => return Err(AppError::BadRequest(format!("unknown difficulty '{other}'"))),
    };

    /* Normalize the correct-answer field before interpreting it. */
    let correct = row.correct.trim().to_lowercase();

    /* Convert the import answer format into the representation expected
       by the question builder. MCQ uses a one-based input number, while
       True/False accepts supported textual aliases. */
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

    /* Construct the internal question input, omitting blank option entries
       and applying defaults for optional explanation and scoring fields. */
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
/* Imports multiple questions in a single request.
   Resolves subjects and categories by name, creating missing taxonomy records,
   validates each row independently, and records successful imports and failures.
   The operation continues processing subsequent rows when an individual row fails. */
pub async fn import(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(req): ApiJson<ImportRequest>,
) -> AppResult<Json<Value>> {
    /* Reject empty import requests and requests exceeding the row limit. */
    if req.items.is_empty() {
        return Err(AppError::bad("nothing to import"));
    }

    if req.items.len() > 1000 {
        return Err(AppError::bad("at most 1000 questions can be imported at once"));
    }

    /* Initialize per-request taxonomy caches and import result counters. */
    let mut tax = Taxonomy { subjects: HashMap::new(), categories: HashMap::new() };
    let mut imported = 0usize;
    let mut failures: Vec<ImportFailure> = vec![];

    /* Process each row independently so that one invalid row does not
       prevent other valid rows from being imported. */
    for (i, row) in req.items.iter().enumerate() {
        let row_no = i + 1;

        /* Keep each row's operations within a result-producing async block,
           allowing its errors to be collected without terminating the loop. */
        let result: AppResult<()> = async {
            /* Require a non-empty subject name before resolving taxonomy. */
            let subject_name = row.subject.trim();
            if subject_name.is_empty() {
                return Err(AppError::bad("subject is required"));
            }

            /* Use a lowercase subject name as the per-request cache key. */
            let key = subject_name.to_lowercase();

            /* Resolve the subject from the cache or database.
               Create and persist a new subject when no match exists. */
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

            /* Resolve an optional category within the selected subject.
               Category cache keys include the subject ID to distinguish
               identically named categories belonging to different subjects. */
            let mut category_id = None;

            if let Some(cname) = row.category.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
                let ckey = (subject_id.clone(), cname.to_lowercase());

                /* Reuse cached categories or find/create the category in the database. */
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

            /* Convert and validate the import row before persisting the question. */
            let input = row_to_input(row, subject_id, category_id)?;
            let (options, correct) = build_options(&input)?;
            let now = now_ms();

            /* Insert the validated question with the importing administrator
               recorded as its creator. */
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

        /* Update the successful import count or retain the row-specific error. */
        match result {
            Ok(()) => imported += 1,
            Err(e) => failures.push(ImportFailure { row: row_no, error: e.to_string() }),
        }
    }

    /* Record aggregate import results in the audit log. */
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

/* Query parameters supported by question export.
   Allows selection of output format, subject, and archive status. */
#[derive(Deserialize)]
pub struct ExportQuery {
    format: Option<String>,
    subject_id: Option<String>,
    status: Option<String>,
}

/// FR-17: bulk export as CSV (default) or JSON. The output can be re-imported unchanged.
/* Exports matching questions as JSON or CSV.
   Resolves subject and category names, converts stored correct-answer
   identifiers into the import representation, and generates the requested
   downloadable response. CSV is used when JSON is not explicitly requested. */
pub async fn export(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ExportQuery>,
) -> AppResult<Response> {
    /* Reuse the question listing filter builder for export filtering.
       Search, category, difficulty, and kind filters are not exposed here. */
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

    /* Retrieve every question matching the export filter. */
    let questions = repo::all_matching(&state.db, filter).await?;

    /* Build lookup maps to convert taxonomy IDs into human-readable names. */
    let subjects: HashMap<String, String> =
        subject_repo::list(&state.db).await?.into_iter().map(|s| (s.id, s.name)).collect();

    let categories: HashMap<String, String> =
        cat_repo::list(&state.db, None).await?.into_iter().map(|c| (c.id, c.name)).collect();

    /* Convert stored question records into the shared import/export format.
       MCQ correct answers are represented as one-based option numbers;
       True/False answers retain their stored identifiers. */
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

    /* Return formatted JSON as a downloadable file when explicitly requested. */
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

    /* Build the CSV header with six option columns so that both smaller
       and larger MCQ option sets use the same export structure. */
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

    /* Serialize each question into a CSV row, filling unused option columns
       and absent optional fields with empty strings. */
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

    /* Return the generated CSV using the shared downloadable CSV response helper. */
    Ok(csv_response("questions.csv", out))
}
