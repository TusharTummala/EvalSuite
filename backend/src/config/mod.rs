
/*
============================================================================
Runtime Configuration
============================================================================

Purpose:
  Loads and provides application configuration from environment variables.

Responsibilities:
  - Configures MongoDB connection and database selection.
  - Defines the backend bind address and permitted frontend origin.
  - Controls secure session-cookie behavior and session expiration.
  - Provides administrator bootstrap credentials.
  - Controls development-only password reset token exposure.
  - Supplies a dedicated configuration for unit tests.

Configuration:
  Environment variables and their default values are defined in from_env().
  Refer to .env.example for the available configuration options.

============================================================================
*/

use std::env;

// Holds the runtime configuration shared across application components.
#[derive(Clone, Debug)]
pub struct Config {
    pub mongo_uri: String,
    pub mongo_db: String,
    pub bind_addr: String,
    // Browser origin allowed to call the API with credentials (CORS + CSRF origin check).
    pub frontend_origin: String,
    pub cookie_secure: bool,
    pub session_ttl_hours: i64,
    pub admin_name: String,
    pub admin_email: String,
    pub admin_password: String,
    // Development only: return the password reset token in the API response
    // (there is no e-mail service, so the token is also written to the server log).
    pub expose_reset_token: bool,
}

// Reads an environment variable as a string.
// Returns the supplied default when the variable is not available.
fn var(key: &str, default: &str) -> String {
    env::var(key).unwrap_or_else(|_| default.to_string())
}

// Reads an environment variable as a boolean flag.
// Recognizes 1, true, yes, and on as true, case-insensitively.
// Uses the supplied default when the variable is unavailable.
fn flag(key: &str, default: bool) -> bool {
    env::var(key)
        .map(|v| matches!(v.to_ascii_lowercase().as_str(), "1" | "true" | "yes" | "on"))
        .unwrap_or(default)
}

impl Config {
    // Loads application configuration from environment variables.
    // Applies default values when variables are missing or session TTL parsing fails.
    pub fn from_env() -> Self {
        Config {
            mongo_uri: var("MONGODB_URI", "mongodb://localhost:27017"),
            mongo_db: var("MONGODB_DB", "evalsuite"),
            bind_addr: var("BIND_ADDR", "0.0.0.0:8080"),
            frontend_origin: var("FRONTEND_ORIGIN", "http://localhost:3000"),
            cookie_secure: flag("COOKIE_SECURE", false),
            session_ttl_hours: var("SESSION_TTL_HOURS", "168").parse().unwrap_or(168),
            admin_name: var("ADMIN_NAME", "Administrator"),
            admin_email: var("ADMIN_EMAIL", "admin@evalsuite.local"),
            admin_password: var("ADMIN_PASSWORD", "Admin@12345"),
            expose_reset_token: flag("EXPOSE_RESET_TOKEN", true),
        }
    }

    // Creates a deterministic configuration for unit tests.
    // Uses a separate database name and an ephemeral backend bind port.
    pub fn for_tests() -> Self {
        Config {
            mongo_uri: "mongodb://localhost:27017".into(),
            mongo_db: "evalsuite_test".into(),
            bind_addr: "127.0.0.1:0".into(),
            frontend_origin: "http://localhost:3000".into(),
            cookie_secure: false,
            session_ttl_hours: 1,
            admin_name: "Admin".into(),
            admin_email: "admin@test.local".into(),
            admin_password: "Admin@12345".into(),
            expose_reset_token: true,
        }
    }
}
