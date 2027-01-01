
/*
============================================================================
Authentication and Authorization Extractors
============================================================================

Provides Axum request extractors for authenticating users and enforcing
role-based access control.

Responsibilities:
  - Validate session cookies against server-side session records.
  - Resolve the authenticated user from the session.
  - Reject requests from disabled accounts.
  - Restrict administrative endpoints to administrators.
  - Restrict student endpoints to students.

Security:
  - The session cookie contains an opaque session token.
  - The token is hashed before looking up the server-side session.
  - Session validity is checked on every authenticated request.

============================================================================
*/

use crate::auth::{session, SESSION_COOKIE};
use crate::database::models::{Role, User};
use crate::errors::AppError;
use crate::users::repository as users_repo;
use crate::AppState;
use axum::{extract::FromRequestParts, http::request::Parts};
use axum_extra::extract::cookie::CookieJar;

/* Authenticated user context extracted from an incoming request.
   Includes the resolved user record and hashed session identifier. */
#[derive(Clone, Debug)]
pub struct AuthUser {
    pub user: User,
    pub session_id: String,
}

/* Role-specific request extractors.
   These wrappers expose the authenticated user after enforcing the
   corresponding role requirement. */
pub struct AdminUser(pub User);
pub struct StudentUser(pub User);

/* Extracts and authenticates any active signed-in user.
   Reads the session cookie, hashes its token, validates the corresponding
   server-side session, loads the associated user, and rejects disabled accounts. */
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        /* Read the session token from the incoming request cookies. */
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar.get(SESSION_COOKIE).map(|c| c.value().to_string()).ok_or(AppError::Unauthorized)?;

        /* Hash the opaque token to obtain the identifier used for the
           server-side session lookup. */
        let session_id = session::hash_token(&token);

        /* Require a valid server-side session associated with the token. */
        let sess = session::find_valid(&state.db, &session_id).await?.ok_or(AppError::Unauthorized)?;

        /* Resolve the user associated with the validated session. */
        let user = users_repo::find_by_id(&state.db, &sess.user_id).await?.ok_or(AppError::Unauthorized)?;

        /* Prevent disabled accounts from accessing authenticated endpoints. */
        if !user.active {
            return Err(AppError::AccountDisabled);
        }

        Ok(AuthUser { user, session_id })
    }
}

/* Extracts an authenticated administrator.
   Reuses the general authentication process and rejects users whose role
   is not Admin. */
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

/* Extracts an authenticated student.
   Reuses the general authentication process and rejects users whose role
   is not Student. */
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
