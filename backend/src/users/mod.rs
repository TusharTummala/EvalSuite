pub mod handlers;
pub mod repository;

use crate::AppState;
use axum::{
    routing::{get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/students", get(handlers::list).post(handlers::create))
        .route("/admin/students/options", get(handlers::options))
        .route("/admin/students/{id}", get(handlers::get).put(handlers::update))
        .route("/admin/students/{id}/password", post(handlers::set_password))
}

/// Create the first administrator from `ADMIN_EMAIL` / `ADMIN_PASSWORD` when none exists.
pub async fn seed_admin(
    db: &crate::database::Db,
    cfg: &crate::config::Config,
) -> crate::errors::AppResult<()> {
    use crate::database::{models::{Role, User}, new_id, now_ms};
    if repository::count_admins(db).await? > 0 {
        return Ok(());
    }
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
    repository::insert(db, &admin).await?;
    tracing::warn!("created initial admin account {} - change the password after first login", admin.email);
    Ok(())
}
