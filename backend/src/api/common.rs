
/*
 =============================================================================
 Shared API Utilities Module
 =============================================================================

 Provides reusable utilities and common functionality for API modules.

 Responsibilities:
   - Standardize JSON request extraction and response serialization.
   - Implement pagination with bounded query parameters.
   - Normalize and validate email addresses.
   - Enforce password complexity and field length requirements.
   - Escape CSV values and prevent spreadsheet formula injection.
   - Generate CSV responses with appropriate HTTP headers.
   - Provide numeric rounding utilities.
   - Validate shared utility behavior through unit tests.

 =============================================================================
*/

use crate::errors::{AppError, AppResult};
use axum::{
    extract::{FromRequest, Json, Request},
    response::IntoResponse,
};
use serde::{de::DeserializeOwned, Serialize};

/*
 Wraps JSON request data and converts extraction failures into the
 application's standardized error response.
*/
pub struct ApiJson<T>(pub T);

/*
 Implements JSON request extraction with application-specific error handling.
 Rejects malformed request bodies using the standard API error type.
*/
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

/*
 Serializes the wrapped value as a JSON response.
*/
impl<T: Serialize> IntoResponse for ApiJson<T> {
    fn into_response(self) -> axum::response::Response {
        Json(self.0).into_response()
    }
}

/*
 Represents a paginated collection with its total record count and
 the pagination parameters used to retrieve the current page.
*/
#[derive(Serialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub total: u64,
    pub page: u64,
    pub limit: u64,
}

/*
 Normalizes pagination parameters and restricts the page size to a safe range.
 Returns the resolved page number, page size, and database offset.
*/
pub fn paging(page: Option<u64>, limit: Option<u64>) -> (u64, u64, u64) {
    let page = page.unwrap_or(1).max(1);
    let limit = limit.unwrap_or(20).clamp(1, 100);
    (page, limit, (page - 1) * limit)
}

/*
 =============================================================================
 Validation Utilities
 =============================================================================
*/

/*
 Trims surrounding whitespace and converts an email address to lowercase.
*/
pub fn normalize_email(email: &str) -> String {
    email.trim().to_lowercase()
}

/*
 Performs basic structural validation of an email address.
 Checks its length, whitespace, local part, and domain structure.
*/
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

/*
 Validates an email address and returns a standardized application error
 when the supplied value does not satisfy the validation rules.
*/
pub fn check_email(email: &str) -> AppResult<()> {
    if valid_email(email) {
        Ok(())
    } else {
        Err(AppError::bad("enter a valid email address"))
    }
}

/*
 Enforces the application's password length and character requirements.
 Requires at least one alphabetic character and one ASCII digit.
*/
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

/*
 Validates the trimmed length of a field against the specified boundaries.
 Returns an application error when the value falls outside the allowed range.
*/
pub fn check_len(field: &str, value: &str, min: usize, max: usize) -> AppResult<()> {
    let n = value.trim().chars().count();
    if n < min || n > max {
        Err(AppError::BadRequest(format!("{field} must be between {min} and {max} characters")))
    } else {
        Ok(())
    }
}

/*
 =============================================================================
 CSV Utilities
 =============================================================================
*/

/*
 Escapes a CSV cell according to CSV quoting rules.
 Prefixes spreadsheet formula characters to reduce formula injection risks.
*/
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

/*
 Converts a collection of values into a comma-separated CSV row.
 Applies cell escaping to every value before joining them.
*/
pub fn csv_row(cells: &[String]) -> String {
    cells.iter().map(|c| csv_cell(c)).collect::<Vec<_>>().join(",")
}

/*
 Builds an HTTP response containing CSV data with download headers.
 Sets the content type and attachment filename for the response.
*/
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

/*
 Rounds a floating-point value to two decimal places.
*/
pub fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/*
 =============================================================================
 Unit Tests
 =============================================================================
*/

/*
 Validates email address acceptance and rejection for representative inputs.
*/
#[cfg(test)]
mod tests {
    use super::*;

    /*
     Verifies that structurally valid email addresses are accepted
     and malformed addresses are rejected.
    */
    #[test]
    fn email_validation() {
        assert!(valid_email("a@b.co"));
        assert!(!valid_email("nope"));
        assert!(!valid_email("a@b"));
        assert!(!valid_email("a b@c.com"));
    }

    /*
     Verifies password length and character requirements.
    */
    #[test]
    fn password_policy() {
        assert!(check_password("abcdef12").is_ok());
        assert!(check_password("short1").is_err());
        assert!(check_password("onlyletters").is_err());
        assert!(check_password("12345678").is_err());
    }

    /*
     Verifies CSV quoting, escaping, and spreadsheet formula protection.
    */
    #[test]
    fn csv_escaping_and_formula_guard() {
        assert_eq!(csv_cell("plain"), "plain");
        assert_eq!(csv_cell("a,b"), "\"a,b\"");
        assert_eq!(csv_cell("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_cell("=1+1"), "'=1+1");
    }

    /*
     Verifies default pagination values and boundary enforcement.
    */
    #[test]
    fn paging_is_clamped() {
        assert_eq!(paging(None, None), (1, 20, 0));
        assert_eq!(paging(Some(3), Some(1000)), (3, 100, 200));
        assert_eq!(paging(Some(0), Some(0)), (1, 1, 0));
    }
}
