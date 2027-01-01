//! Authentication / authorisation extractors.
//!
//! * `AuthUser`    – any signed-in, active user
//! * `AdminUser`   – signed-in admin
//! * `StudentUser` – signed-in student
//!
//! Sessions are validated server-side on every request (the cookie only carries an opaque token).

use crate::auth::{session, SESSION_COOKIE};
use crate::database::models::{Role, User};
use crate::errors::AppError;
use crate::users::repository as users_repo;
use crate::AppState;
use axum::{extract::FromRequestParts, http::request::Parts};
use axum_extra::extract::cookie::CookieJar;

#[derive(Clone, Debug)]
pub struct AuthUser {
    pub user: User,
    pub session_id: String,
}

pub struct AdminUser(pub User);
pub struct StudentUser(pub User);

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar.get(SESSION_COOKIE).map(|c| c.value().to_string()).ok_or(AppError::Unauthorized)?;
        let session_id = session::hash_token(&token);
        let sess = session::find_valid(&state.db, &session_id).await?.ok_or(AppError::Unauthorized)?;
        let user = users_repo::find_by_id(&state.db, &sess.user_id).await?.ok_or(AppError::Unauthorized)?;
        if !user.active {
            return Err(AppError::AccountDisabled);
        }
        Ok(AuthUser { user, session_id })
    }
}

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let auth = AuthUser::from_request_parts(parts, state).await?;
        if auth.user.role != Role::Admin {
            return Err(AppError::Forbidden);
        }
        Ok(AdminUser(auth.user))
    }
}

impl FromRequestParts<AppState> for StudentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let auth = AuthUser::from_request_parts(parts, state).await?;
        if auth.user.role != Role::Student {
            return Err(AppError::Forbidden);
        }
        Ok(StudentUser(auth.user))
    }
}
