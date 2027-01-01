
/*
============================================================================
Category API Handlers
============================================================================

Purpose:
  Provides API handlers for managing categories within subjects.

Responsibilities:
  - Lists categories, optionally filtered by subject.
  - Creates categories associated with existing subjects.
  - Validates category names and prevents duplicate names within a subject.
  - Renames existing categories.
  - Prevents deletion of categories that still contain questions.
  - Records administrative category operations in the audit log.

Authorization:
  - Authenticated users can list categories.
  - Administrative privileges are required to create, update, and delete categories.

============================================================================
*/

use super::repository as repo;
use crate::api::audit;
use crate::api::common::{check_len, ApiJson};
use crate::database::{models::Category, new_id, now_ms};
use crate::errors::{AppError, AppResult};
use crate::middleware::auth::{AdminUser, AuthUser};
use crate::question_bank::repository as q_repo;
use crate::subjects::repository as subject_repo;
use crate::AppState;
use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};

// Query parameters supported by the category listing endpoint.
#[derive(Deserialize)]
pub struct ListQuery {
    subject_id: Option<String>,
}

// Returns categories, optionally restricted to a specific subject.
// Requires authentication.
pub async fn list(
    State(state): State<AppState>,
    _auth: AuthUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Value>> {
    Ok(Json(json!({ "items": repo::list(&state.db, q.subject_id.as_deref()).await? })))
}

// Request payload for creating a category under a subject.
#[derive(Deserialize)]
pub struct CreateCategory {
    subject_id: String,
    name: String,
}

// Creates a category after validating its name and verifying that the
// associated subject exists and does not already contain a category with that name.
// Records the successful operation in the administrative audit log.
pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(req): ApiJson<CreateCategory>,
) -> AppResult<Json<Category>> {
    check_len("name", &req.name, 2, 80)?;
    subject_repo::find_by_id(&state.db, &req.subject_id).await?.ok_or_else(|| AppError::not_found("subject"))?;
    if repo::find_by_name_ci(&state.db, &req.subject_id, &req.name).await?.is_some() {
        return Err(AppError::conflict("this subject already has a category with that name"));
    }
    let category = Category {
        id: new_id(),
        subject_id: req.subject_id,
        name: req.name.trim().to_string(),
        created_at: now_ms(),
    };
    repo::insert(&state.db, &category).await?;
    audit::record(&state.db, &admin, "category.create", "category", &category.id, json!({ "name": category.name }))
        .await;
    Ok(Json(category))
}

// Request payload for renaming an existing category.
#[derive(Deserialize)]
pub struct RenameCategory {
    name: String,
}

// Updates a category name after validating the input and checking for
// case-insensitive name conflicts within the category's subject.
// Records the update and returns the refreshed category.
pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(req): ApiJson<RenameCategory>,
) -> AppResult<Json<Category>> {
    check_len("name", &req.name, 2, 80)?;
    let existing = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("category"))?;
    if let Some(other) = repo::find_by_name_ci(&state.db, &existing.subject_id, &req.name).await? {
        if other.id != id {
            return Err(AppError::conflict("this subject already has a category with that name"));
        }
    }
    repo::rename(&state.db, &id, req.name.trim()).await?;
    audit::record(&state.db, &admin, "category.update", "category", &id, json!({ "name": req.name })).await;
    let updated = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("category"))?;
    Ok(Json(updated))
}

// Deletes a category only when it exists and has no associated questions.
// Records the successful deletion in the administrative audit log.
pub async fn delete(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("category"))?;
    if q_repo::count_for_category(&state.db, &id).await? > 0 {
        return Err(AppError::conflict("this category still has questions; reassign or archive them first"));
    }
    repo::delete(&state.db, &id).await?;
    audit::record(&state.db, &admin, "category.delete", "category", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}
