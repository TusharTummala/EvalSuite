
/*
============================================================================
Student Administration Handlers
============================================================================

Purpose:
  Implements administrator-managed student account operations for FR-07.

Responsibilities:
  - List and retrieve student accounts.
  - Provide active student options for examination eligibility configuration.
  - Create student accounts with validated credentials.
  - Update student details and account activation status.
  - Revoke sessions when accounts are deactivated.
  - Reset student passwords and revoke existing sessions.
  - Record administrative operations in the audit log.

============================================================================
*/

use super::repository as repo;
use crate::api::audit;
use crate::api::common::{check_email, check_len, check_password, normalize_email, paging, ApiJson, Page};
use crate::auth::{password, session};
use crate::database::{
    models::{Role, User, UserPublic},
    new_id, now_ms,
};
use crate::errors::{AppError, AppResult};
use crate::middleware::auth::AdminUser;
use crate::AppState;
use axum::{
    extract::{Path, Query, State},
    Json,
};
use mongodb::bson::doc;
use serde::Deserialize;
use serde_json::{json, Value};

/*
============================================================================
Student Listing
============================================================================
*/

// Defines optional filters and pagination parameters for the student listing.
#[derive(Deserialize)]
pub struct ListQuery {
    search: Option<String>,
    active: Option<bool>,
    page: Option<u64>,
    limit: Option<u64>,
}

// Returns a paginated list of students with optional search and activation filters.
// Converts database user records into public representations.
pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<ListQuery>,
) -> AppResult<Json<Page<UserPublic>>> {
    let (page, limit, skip) = paging(q.page, q.limit);
    let (users, total) = repo::list_students(&state.db, q.search.as_deref(), q.active, skip, limit).await?;
    Ok(Json(Page { items: users.iter().map(UserPublic::from).collect(), total, page, limit }))
}

/*
============================================================================
Student Eligibility Options
============================================================================
*/

// Returns a compact list of all active students for examination eligibility selection.
pub async fn options(State(state): State<AppState>, _admin: AdminUser) -> AppResult<Json<Value>> {
    let users = repo::all_active_students(&state.db).await?;
    let items: Vec<Value> =
        users.iter().map(|u| json!({ "id": u.id, "name": u.name, "email": u.email })).collect();
    Ok(Json(json!({ "items": items })))
}

/*
============================================================================
Student Retrieval
============================================================================
*/

// Retrieves a student by ID and returns only their public account information.
// Accounts belonging to other roles are treated as not found.
pub async fn get(
    State(state): State<AppState>,
    _admin: AdminUser,
    Path(id): Path<String>,
) -> AppResult<Json<UserPublic>> {
    let user = repo::find_by_id(&state.db, &id).await?.filter(|u| u.role == Role::Student);
    user.as_ref().map(|u| Json(UserPublic::from(u))).ok_or_else(|| AppError::not_found("student"))
}

/*
============================================================================
Student Creation
============================================================================
*/

// Defines the required fields for administrator-created student accounts.
#[derive(Deserialize)]
pub struct CreateStudent {
    name: String,
    email: String,
    password: String,
}

// Creates a student account after validating the name, email, and password.
// Hashes the password before persistence and records the creation in the audit log.
pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    ApiJson(req): ApiJson<CreateStudent>,
) -> AppResult<Json<UserPublic>> {
    check_len("name", &req.name, 2, 80)?;
    let email = normalize_email(&req.email);
    check_email(&email)?;
    check_password(&req.password)?;
    if repo::find_by_email(&state.db, &email).await?.is_some() {
        return Err(AppError::conflict("an account with this email already exists"));
    }
    let now = now_ms();
    let user = User {
        id: new_id(),
        name: req.name.trim().to_string(),
        email,
        password_hash: password::hash(req.password).await?,
        role: Role::Student,
        active: true,
        reset_token_hash: None,
        reset_expires_at: None,
        created_at: now,
        updated_at: now,
    };
    repo::insert(&state.db, &user).await?;
    audit::record(&state.db, &admin, "student.create", "user", &user.id, json!({ "email": user.email })).await;
    Ok(Json(UserPublic::from(&user)))
}

/*
============================================================================
Student Updates
============================================================================
*/

// Defines optional fields that administrators can modify on a student account.
#[derive(Deserialize)]
pub struct UpdateStudent {
    name: Option<String>,
    email: Option<String>,
    active: Option<bool>,
}

// Updates the supplied student account fields after validating provided values.
// Revokes all existing sessions when the account is deactivated.
pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(req): ApiJson<UpdateStudent>,
) -> AppResult<Json<UserPublic>> {
    let existing = repo::find_by_id(&state.db, &id)
        .await?
        .filter(|u| u.role == Role::Student)
        .ok_or_else(|| AppError::not_found("student"))?;
    let mut set = doc! {};
    if let Some(name) = &req.name {
        check_len("name", name, 2, 80)?;
        set.insert("name", name.trim());
    }
    if let Some(email) = &req.email {
        let email = normalize_email(email);
        check_email(&email)?;
        if email != existing.email {
            if repo::find_by_email(&state.db, &email).await?.is_some() {
                return Err(AppError::conflict("an account with this email already exists"));
            }
            set.insert("email", email);
        }
    }
    if let Some(active) = req.active {
        set.insert("active", active);
    }
    if !set.is_empty() {
        repo::update_fields(&state.db, &id, set).await?;
    }
    if req.active == Some(false) {
        session::revoke_all(&state.db, &id, None).await?;
    }
    audit::record(
        &state.db,
        &admin,
        "student.update",
        "user",
        &id,
        json!({ "name": req.name, "email": req.email, "active": req.active }),
    )
    .await;
    let updated = repo::find_by_id(&state.db, &id).await?.ok_or_else(|| AppError::not_found("student"))?;
    Ok(Json(UserPublic::from(&updated)))
}

/*
============================================================================
Student Password Management
============================================================================
*/

// Defines the password payload used when an administrator resets a student password.
#[derive(Deserialize)]
pub struct SetPassword {
    password: String,
}

// Replaces a student's password after validating and hashing the new value.
// Revokes all existing sessions so the student must authenticate again.
pub async fn set_password(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<String>,
    ApiJson(req): ApiJson<SetPassword>,
) -> AppResult<Json<Value>> {
    repo::find_by_id(&state.db, &id)
        .await?
        .filter(|u| u.role == Role::Student)
        .ok_or_else(|| AppError::not_found("student"))?;
    check_password(&req.password)?;
    let hash = password::hash(req.password).await?;
    repo::set_password(&state.db, &id, &hash).await?;
    session::revoke_all(&state.db, &id, None).await?;
    audit::record(&state.db, &admin, "student.reset_password", "user", &id, json!({})).await;
    Ok(Json(json!({ "ok": true })))
}
