//! Cross-cutting HTTP concerns: auth extractors, CSRF origin check and security headers.

pub mod auth;

use crate::errors::AppError;
use crate::AppState;
use axum::{
    extract::{Request, State},
    http::{header, HeaderValue, Method},
    middleware::Next,
    response::Response,
};
use tower_http::set_header::SetResponseHeaderLayer;

/// CSRF defence in depth (on top of `SameSite=Lax` cookies): state-changing requests that carry
/// an `Origin` header must come from the configured frontend origin.
pub async fn origin_check(State(state): State<AppState>, req: Request, next: Next) -> Result<Response, AppError> {
    let mutating = !matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    if mutating {
        if let Some(origin) = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            if origin != state.config.frontend_origin {
                return Err(AppError::Forbidden);
            }
        }
    }
    Ok(next.run(req).await)
}

pub fn security_headers() -> [SetResponseHeaderLayer<HeaderValue>; 3] {
    [
        SetResponseHeaderLayer::if_not_present(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")),
        SetResponseHeaderLayer::if_not_present(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY")),
        SetResponseHeaderLayer::if_not_present(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")),
    ]
}
