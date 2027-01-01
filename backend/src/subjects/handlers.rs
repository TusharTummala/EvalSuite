use super::repository as repo;
use crate::api::audit;
use crate::api::common::{check_len, ApiJson};
use crate::categories::repository as cat_repo;
use crate::database::{models::Subject, new_id, now_ms};
use crate::errors::{AppError, AppResult};
use crate::middleware::auth::{AdminUser, AuthUser};
use crate::question_bank::repository as q_repo;
use crate::AppState;
use axum::{
    extract::{Path, State},
    Json,
};
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::{json, Value};

pub async fn list(State(state): State<AppState>, _auth: AuthUser) -> AppResult<Json<Value>> {
    Ok(Json(json!({ "items": repo::list(&state.db).await? })))
}

#[derive(Deserialize)]
pub struct SubjectInput {
    name: String,
    description: Option<String>,
}

pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(req): ApiJson<SubjectInput>,
) -> AppResult<Json<Subject>> {
    check_len("name", &req.name, 2, 80)?;
    if repo::find_by_name_ci(&state.db, &req.name).await?.is_some() {
        return Err(AppError::conflict("a subject with this name already exists"));
    }
    let subject = Subject {
        id: new_id(),
        name: req.name.trim().to_string(),
        description: req.description.unwrap_or_default().trim().to_string(),
        created_at: now_ms(),
    };
    repo::insert(&state.db, &subject).await?;
    audit::record(&state.db, &admin, "subject.create", "subject", &subject.id, json!({ "name": subject.name })).await;
    Ok(Json(subject))
}

pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(req): ApiJson<SubjectInput>,
) -> AppResult<Json<Subject>> {
    check_len("name", &req.name, 2, 80)?;
    repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("subject"))?;
    if let Some(other) = repo::find_by_name_ci(&state.db, &req.name).await? {
        if other.id != id {
            return Err(AppError::conflict("a subject with this name already exists"));
        }
    }
    repo::update(
        &state.db,
        &id,
        doc! {"name": req.name.trim(), "description": req.description.unwrap_or_default().trim()},
    )
    .await?;
    audit::record(&state.db, &admin, "subject.update", "subject", &id, json!({ "name": req.name })).await;
    let updated = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("subject"))?;
    Ok(Json(updated))
}

pub async fn delete(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("subject"))?;
    if q_repo::count_for_subject(&state.db, &id).await? > 0 {
        return Err(AppError::conflict("this subject still has questions; archive or move them first"));
    }
    cat_repo::delete_for_subject(&state.db, &id).await?;
    repo::delete(&state.db, &id).await?;
    audit::record(&state.db, &admin, "subject.delete", "subject", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}
