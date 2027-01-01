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

#[derive(Deserialize)]
pub struct ListQuery {
    subject_id: Option<String>,
}

pub async fn list(
    State(state): State<AppState>,
    _auth: AuthUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Value>> {
    Ok(Json(json!({ "items": repo::list(&state.db, q.subject_id.as_deref()).await? })))
}

#[derive(Deserialize)]
pub struct CreateCategory {
    subject_id: String,
    name: String,
}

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

#[derive(Deserialize)]
pub struct RenameCategory {
    name: String,
}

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
