use super::{password, session, SESSION_COOKIE};
use crate::api::common::{check_email, check_len, check_password, normalize_email, ApiJson};
use crate::database::{
    models::{Role, User, UserPublic},
    new_id, now_ms,
};
use crate::errors::{AppError, AppResult};
use crate::middleware::auth::AuthUser;
use crate::users::repository as users_repo;
use crate::AppState;
use axum::{extract::State, http::{header, HeaderMap}, Json};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use rand::RngCore;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

fn session_cookie(state: &AppState, token: String) -> Cookie<'static> {
    Cookie::build((SESSION_COOKIE, token))
        .http_only(true)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .path("/")
        .max_age(time::Duration::hours(state.config.session_ttl_hours))
        .build()
}

fn user_agent(headers: &HeaderMap) -> String {
    headers.get(header::USER_AGENT).and_then(|v| v.to_str().ok()).unwrap_or("").to_string()
}

#[derive(Deserialize)]
pub struct RegisterRequest {
    name: String,
    email: String,
    password: String,
}

/// FR-02: student self-registration (signs the new student in).
pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    ApiJson(req): ApiJson<RegisterRequest>,
) -> AppResult<(CookieJar, Json<Value>)> {
    check_len("name", &req.name, 2, 80)?;
    let email = normalize_email(&req.email);
    check_email(&email)?;
    check_password(&req.password)?;
    if users_repo::find_by_email(&state.db, &email).await?.is_some() {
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
    users_repo::insert(&state.db, &user).await?;
    let token = session::create(&state.db, &user.id, state.config.session_ttl_hours, &user_agent(&headers)).await?;
    Ok((jar.add(session_cookie(&state, token)), Json(json!({ "user": UserPublic::from(&user) }))))
}

#[derive(Deserialize)]
pub struct LoginRequest {
    email: String,
    password: String,
}

/// FR-01 / FR-03: admin and student login.
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    ApiJson(req): ApiJson<LoginRequest>,
) -> AppResult<(CookieJar, Json<Value>)> {
    let email = normalize_email(&req.email);
    state.limiter.check(&email, now_ms())?;

    let user = users_repo::find_by_email(&state.db, &email).await?;
    let verified = match &user {
        Some(u) => password::verify(req.password.clone(), u.password_hash.clone()).await,
        None => {
            password::verify_dummy(req.password.clone()).await;
            false
        }
    };
    let user = match (user, verified) {
        (Some(u), true) => u,
        _ => {
            state.limiter.record_failure(&email, now_ms());
            return Err(AppError::InvalidCredentials);
        }
    };
    if !user.active {
        return Err(AppError::AccountDisabled);
    }
    state.limiter.clear(&email);
    let token = session::create(&state.db, &user.id, state.config.session_ttl_hours, &user_agent(&headers)).await?;
    Ok((jar.add(session_cookie(&state, token)), Json(json!({ "user": UserPublic::from(&user) }))))
}

pub async fn logout(State(state): State<AppState>, jar: CookieJar) -> AppResult<(CookieJar, Json<Value>)> {
    if let Some(c) = jar.get(SESSION_COOKIE) {
        session::revoke(&state.db, &session::hash_token(c.value())).await?;
    }
    let removal = Cookie::build((SESSION_COOKIE, "")).path("/").build();
    Ok((jar.remove(removal), Json(json!({ "ok": true }))))
}

pub async fn me(auth: AuthUser) -> Json<Value> {
    Json(json!({ "user": UserPublic::from(&auth.user) }))
}

#[derive(Deserialize)]
pub struct ProfileRequest {
    name: String,
}

/// FR-08: update profile.
pub async fn update_profile(
    State(state): State<AppState>,
    auth: AuthUser,
    ApiJson(req): ApiJson<ProfileRequest>,
) -> AppResult<Json<Value>> {
    check_len("name", &req.name, 2, 80)?;
    users_repo::update_name(&state.db, &auth.user.id, req.name.trim()).await?;
    let user = users_repo::find_by_id(&state.db, &auth.user.id).await?.ok_or(AppError::Unauthorized)?;
    Ok(Json(json!({ "user": UserPublic::from(&user) })))
}

#[derive(Deserialize)]
pub struct ChangePasswordRequest {
    current_password: String,
    new_password: String,
}

/// FR-08: change password. All other sessions are revoked.
pub async fn change_password(
    State(state): State<AppState>,
    auth: AuthUser,
    ApiJson(req): ApiJson<ChangePasswordRequest>,
) -> AppResult<Json<Value>> {
    if !password::verify(req.current_password, auth.user.password_hash.clone()).await {
        return Err(AppError::bad("current password is incorrect"));
    }
    check_password(&req.new_password)?;
    let hash = password::hash(req.new_password).await?;
    users_repo::set_password(&state.db, &auth.user.id, &hash).await?;
    let revoked = session::revoke_all(&state.db, &auth.user.id, Some(&auth.session_id)).await?;
    Ok(Json(json!({ "ok": true, "revoked_sessions": revoked })))
}

/// Session revocation: sign out everywhere else.
pub async fn revoke_all_sessions(State(state): State<AppState>, auth: AuthUser) -> AppResult<Json<Value>> {
    let revoked = session::revoke_all(&state.db, &auth.user.id, Some(&auth.session_id)).await?;
    Ok(Json(json!({ "ok": true, "revoked_sessions": revoked })))
}

#[derive(Deserialize)]
pub struct ForgotRequest {
    email: String,
}

fn hash_reset_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// FR-05 (part 1): issue a single-use reset token valid for 30 minutes.
///
/// There is no e-mail service in this project, so the token is written to the server log and
/// (when `EXPOSE_RESET_TOKEN=true`, the development default) returned in the response.
/// The response is identical for unknown e-mails to avoid account enumeration.
pub async fn forgot_password(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<ForgotRequest>,
) -> AppResult<Json<Value>> {
    let email = normalize_email(&req.email);
    let mut exposed: Option<String> = None;
    if let Some(user) = users_repo::find_by_email(&state.db, &email).await? {
        if user.active {
            let mut bytes = [0u8; 24];
            rand::thread_rng().fill_bytes(&mut bytes);
            let token = hex::encode(bytes);
            users_repo::set_reset_token(&state.db, &user.id, &hash_reset_token(&token), now_ms() + 30 * 60 * 1000)
                .await?;
            if state.config.expose_reset_token {
                tracing::info!("password reset token for {email}: {token}");
                exposed = Some(token);
            }
        }
    }
    Ok(Json(json!({
        "message": "If an account exists for that email, a reset link has been issued.",
        "reset_token": exposed,
    })))
}

#[derive(Deserialize)]
pub struct ResetRequest {
    token: String,
    password: String,
}

/// FR-05 (part 2): set a new password using a reset token. Revokes every session.
pub async fn reset_password(
    State(state): State<AppState>,
    ApiJson(req): ApiJson<ResetRequest>,
) -> AppResult<Json<Value>> {
    check_password(&req.password)?;
    let user = users_repo::find_by_reset_hash(&state.db, &hash_reset_token(req.token.trim()))
        .await?
        .filter(|u| u.reset_expires_at.map(|t| t > now_ms()).unwrap_or(false))
        .ok_or_else(|| AppError::bad("this reset token is invalid or has expired"))?;
    let hash = password::hash(req.password).await?;
    users_repo::set_password(&state.db, &user.id, &hash).await?;
    session::revoke_all(&state.db, &user.id, None).await?;
    Ok(Json(json!({ "ok": true })))
}
