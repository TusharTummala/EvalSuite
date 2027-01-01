
/*
============================================================================
Student Management Module
============================================================================

Purpose:
  Provides student account management and initial administrator setup.

Responsibilities:
  - Exposes student handlers and repository operations.
  - Registers administrative student management endpoints.
  - Creates the initial administrator when no administrator account exists.
  - Initializes the administrator using configured credentials.

============================================================================
*/

pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post},
    Router,
};

/*
============================================================================
Route Registration
============================================================================
*/

// Builds the student management router and registers administrative endpoints.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/students", get(handlers::list).post(handlers::create))
        .route("/admin/students/options", get(handlers::options))
        .route("/admin/students/{id}", get(handlers::get).put(handlers::update))
        .route("/admin/students/{id}/password", post(handlers::set_password))
}

/*
============================================================================
Initial Administrator Seeding
============================================================================
*/

// Creates the initial administrator using ADMIN_EMAIL and ADMIN_PASSWORD
// configuration when no administrator account currently exists.
pub async fn seed_admin(
    db: &crate::database::Db,
    cfg: &crate::config::Config,
) -> crate::errors::AppResult<()> {
    use crate::database::{models::{Role, User}, new_id, now_ms};

    // Skip initialization when at least one administrator already exists.
    if repository::count_admins(db).await? > 0 {
        return Ok(());
    }

    // Build the initial administrator account using the configured credentials.
    let now = now_ms();
    let admin = User {
        id: new_id(),
        name: cfg.admin_name.clone(),
        email: cfg.admin_email.trim().to_lowercase(),
        password_hash: crate::auth::password::hash(cfg.admin_password.clone()).await?,
        role: Role::Admin,
        active: true,
        reset_token_hash: None,
        reset_expires_at: None,
        created_at: now,
        updated_at: now,
    };

    // Persist the administrator and log a warning to change the initial password.
    repository::insert(db, &admin).await?;
    tracing::warn!("created initial admin account {} - change the password after first login", admin.email);
    Ok(())
}
