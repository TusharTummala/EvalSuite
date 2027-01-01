
/*
============================================================================
Application Error Handling
============================================================================

Defines the application's centralized error type and its conversion into
structured JSON HTTP responses.

Responsibilities:
  - Represent application-level errors consistently.
  - Map errors to appropriate HTTP status codes and error identifiers.
  - Prevent internal error details from being exposed to API clients.
  - Convert MongoDB and BSON errors into application errors.

============================================================================
*/

use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::json;

/* Standard result type used throughout the application. */
pub type AppResult<T> = Result<T, AppError>;

/* Centralized application error variants with their corresponding display messages. */
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    BadRequest(String),

    #[error("authentication required")]
    Unauthorized,

    #[error("invalid email or password")]
    InvalidCredentials,

    #[error("you do not have permission to perform this action")]
    Forbidden,

    #[error("this account has been disabled")]
    AccountDisabled,

    #[error("{0}")]
    NotFound(String),

    #[error("{0}")]
    Conflict(String),

    #[error("too many attempts, please try again later")]
    TooManyRequests,

    #[error("{0}")]
    Internal(String),
}

impl AppError {
    /* Creates a bad-request error with the supplied message. */
    pub fn bad(msg: impl Into<String>) -> Self {
        AppError::BadRequest(msg.into())
    }

    /* Creates a not-found error using the supplied resource name. */
    pub fn not_found(what: &str) -> Self {
        AppError::NotFound(format!("{what} not found"))
    }

    /* Creates a conflict error with the supplied message. */
    pub fn conflict(msg: impl Into<String>) -> Self {
        AppError::Conflict(msg.into())
    }

    /* Maps each application error variant to its HTTP status and stable error code. */
    fn parts(&self) -> (StatusCode, &'static str) {
        match self {
            AppError::BadRequest(_) => (StatusCode::BAD_REQUEST, "bad_request"),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "unauthorized"),
            AppError::InvalidCredentials => (StatusCode::UNAUTHORIZED, "invalid_credentials"),
            AppError::Forbidden => (StatusCode::FORBIDDEN, "forbidden"),
            AppError::AccountDisabled => (StatusCode::FORBIDDEN, "account_disabled"),
            AppError::NotFound(_) => (StatusCode::NOT_FOUND, "not_found"),
            AppError::Conflict(_) => (StatusCode::CONFLICT, "conflict"),
            AppError::TooManyRequests => (StatusCode::TOO_MANY_REQUESTS, "too_many_requests"),
            AppError::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal_error"),
        }
    }
}

/* Converts application errors into structured JSON HTTP responses. */
impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code) = self.parts();

        /* Log internal details while returning a generic message to the client. */
        let message = match &self {
            AppError::Internal(detail) => {
                tracing::error!("internal error: {detail}");
                "something went wrong on our side".to_string()
            }
            other => other.to_string(),
        };

        (status, Json(json!({ "error": { "code": code, "message": message } }))).into_response()
    }
}

/* Converts MongoDB driver errors into application-level errors. */
impl From<mongodb::error::Error> for AppError {
    fn from(e: mongodb::error::Error) -> Self {
        let text = e.to_string();

        /* Translate duplicate-key errors into a client-facing conflict response. */
        if text.contains("E11000") {
            AppError::Conflict("a record with the same unique value already exists".into())
        } else {
            AppError::Internal(text)
        }
    }
}

/* Converts BSON serialization errors into internal application errors. */
impl From<mongodb::bson::ser::Error> for AppError {
    fn from(e: mongodb::bson::ser::Error) -> Self {
        AppError::Internal(e.to_string())
    }
}

/* Converts BSON deserialization errors into internal application errors. */
impl From<mongodb::bson::de::Error> for AppError {
    fn from(e: mongodb::bson::de::Error) -> Self {
        AppError::Internal(e.to_string())
    }
}
