
/*
============================================================================
HTTP Middleware
============================================================================

Provides cross-cutting HTTP middleware and response configuration for
application-wide security and request handling.

Responsibilities:
  - Expose authentication and authorization request extractors.
  - Validate request origins for state-changing operations.
  - Apply standard security headers to HTTP responses.

============================================================================
*/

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

/* Validates the Origin header on state-changing requests.
   Requests carrying an Origin header must match the configured frontend
   origin. This provides an additional CSRF defence alongside SameSite=Lax
   session cookies. Requests without an Origin header are not rejected by
   this middleware. */
pub async fn origin_check(State(state): State<AppState>, req: Request, next: Next) -> Result<Response, AppError> {
    /* Treat every method other than GET, HEAD, and OPTIONS as mutating. */
    let mutating = !matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);

    if mutating {
        /* Validate the Origin header when present and convertible to a string. */
        if let Some(origin) = req.headers().get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            if origin != state.config.frontend_origin {
                return Err(AppError::Forbidden);
            }
        }
    }

    /* Continue processing the request when origin validation succeeds
       or when the request does not require origin validation. */
    Ok(next.run(req).await)
}

/* Creates response-header middleware layers for standard security headers.
   Existing values are preserved because each layer only sets its header
   when that header is not already present. */
pub fn security_headers() -> [SetResponseHeaderLayer<HeaderValue>; 3] {
    [
        /* Prevent browsers from interpreting responses as a different MIME type. */
        SetResponseHeaderLayer::if_not_present(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")),

        /* Prevent the application from being embedded in frames. */
        SetResponseHeaderLayer::if_not_present(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY")),

        /* Prevent the browser from sending referrer information. */
        SetResponseHeaderLayer::if_not_present(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer")),
    ]
}
