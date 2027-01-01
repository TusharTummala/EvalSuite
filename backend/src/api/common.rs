//! Helpers shared by every API module: JSON extractor, pagination, validation, CSV.

use crate::errors::{AppError, AppResult};
use axum::{
    extract::{FromRequest, Json, Request},
    response::IntoResponse,
};
use serde::{de::DeserializeOwned, Serialize};

/// `Json<T>` that reports malformed bodies using the standard error envelope.
pub struct ApiJson<T>(pub T);

impl<S, T> FromRequest<S> for ApiJson<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(req, state).await {
            Ok(Json(value)) => Ok(ApiJson(value)),
            Err(rejection) => Err(AppError::BadRequest(format!("invalid request body: {}", rejection.body_text()))),
        }
    }
}

impl<T: Serialize> IntoResponse for ApiJson<T> {
    fn into_response(self) -> axum::response::Response {
        Json(self.0).into_response()
    }
}

#[derive(Serialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub total: u64,
    pub page: u64,
    pub limit: u64,
}

/// Clamp user supplied paging parameters; returns `(page, limit, skip)`.
pub fn paging(page: Option<u64>, limit: Option<u64>) -> (u64, u64, u64) {
    let page = page.unwrap_or(1).max(1);
    let limit = limit.unwrap_or(20).clamp(1, 100);
    (page, limit, (page - 1) * limit)
}

// ------------------------------------------------------------ validation

pub fn normalize_email(email: &str) -> String {
    email.trim().to_lowercase()
}

pub fn valid_email(email: &str) -> bool {
    let e = email.trim();
    if e.len() < 5 || e.len() > 254 || e.contains(char::is_whitespace) {
        return false;
    }
    match e.split_once('@') {
        Some((local, domain)) => {
            !local.is_empty()
                && !domain.contains('@')
                && domain.contains('.')
                && !domain.starts_with('.')
                && !domain.ends_with('.')
        }
        None => false,
    }
}

pub fn check_email(email: &str) -> AppResult<()> {
    if valid_email(email) {
        Ok(())
    } else {
        Err(AppError::bad("enter a valid email address"))
    }
}

pub fn check_password(password: &str) -> AppResult<()> {
    let ok_len = (8..=128).contains(&password.chars().count());
    let has_letter = password.chars().any(|c| c.is_alphabetic());
    let has_digit = password.chars().any(|c| c.is_ascii_digit());
    if ok_len && has_letter && has_digit {
        Ok(())
    } else {
        Err(AppError::bad("password must be 8-128 characters and contain at least one letter and one digit"))
    }
}

pub fn check_len(field: &str, value: &str, min: usize, max: usize) -> AppResult<()> {
    let n = value.trim().chars().count();
    if n < min || n > max {
        Err(AppError::BadRequest(format!("{field} must be between {min} and {max} characters")))
    } else {
        Ok(())
    }
}

// ------------------------------------------------------------------- CSV

/// Quote a CSV cell. Cells that start with a formula character are prefixed with `'`
/// so spreadsheet software does not execute them.
pub fn csv_cell(value: &str) -> String {
    let mut v = value.to_string();
    if v.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        v.insert(0, '\'');
    }
    if v.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", v.replace('"', "\"\""))
    } else {
        v
    }
}

pub fn csv_row(cells: &[String]) -> String {
    cells.iter().map(|c| csv_cell(c)).collect::<Vec<_>>().join(",")
}

pub fn csv_response(filename: &str, body: String) -> axum::response::Response {
    (
        [
            (axum::http::header::CONTENT_TYPE, "text/csv; charset=utf-8".to_string()),
            (
                axum::http::header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{filename}\""),
            ),
        ],
        body,
    )
        .into_response()
}

pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_validation() {
        assert!(valid_email("a@b.co"));
        assert!(!valid_email("nope"));
        assert!(!valid_email("a@b"));
        assert!(!valid_email("a b@c.com"));
    }

    #[test]
    fn password_policy() {
        assert!(check_password("abcdef12").is_ok());
        assert!(check_password("short1").is_err());
        assert!(check_password("onlyletters").is_err());
        assert!(check_password("12345678").is_err());
    }

    #[test]
    fn csv_escaping_and_formula_guard() {
        assert_eq!(csv_cell("plain"), "plain");
        assert_eq!(csv_cell("a,b"), "\"a,b\"");
        assert_eq!(csv_cell("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_cell("=1+1"), "'=1+1");
    }

    #[test]
    fn paging_is_clamped() {
        assert_eq!(paging(None, None), (1, 20, 0));
        assert_eq!(paging(Some(3), Some(1000)), (3, 100, 200));
        assert_eq!(paging(Some(0), Some(0)), (1, 1, 0));
    }
}
