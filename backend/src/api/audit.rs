/*
 =============================================================================
 Audit Log Module
 =============================================================================

 Manages the recording and retrieval of administrative activity.

 Responsibilities:
   - Record administrative actions with actor and target information.
   - Store additional action metadata for audit traceability.
   - Handle audit logging failures without interrupting application requests.
   - Provide administrators with paginated audit log access.
   - Support filtering audit entries by action.
   - Return audit records in reverse chronological order.

 =============================================================================
*/

use super::common::{paging, Page};
use crate::database::{collect, models::AuditLog, new_id, now_ms, Db};
use crate::errors::AppResult;
use crate::middleware::auth::AdminUser;
use crate::AppState;
use axum::{
    extract::{Query, State},
    Json,
};
use mongodb::bson::doc;
use serde::Deserialize;

/*
 Records an administrative action with actor, target, and metadata details.
 Audit logging failures are reported without interrupting the original request.
 */

pub async fn record(
    db: &Db,
    actor: &crate::database::models::User,
    action: &str,
    target_type: &str,
    target_id: &str,
    meta: serde_json::Value,
) {
    let entry = AuditLog {
        id: new_id(),
        actor_id: actor.id.clone(),
        actor_name: actor.name.clone(),
        action: action.into(),
        target_type: target_type.into(),
        target_id: target_id.into(),
        meta,
        created_at: now_ms(),
    };
    if let Err(e) = db.audit_logs.insert_one(&entry).await {
        tracing::warn!("failed to write audit log: {e}");
    }
}

/*
 Defines the query parameters supported by the audit log listing endpoint.
 Supports pagination and filtering by administrative action.
 */

#[derive(Deserialize)]
pub struct AuditQuery {
    page: Option<u64>,
    limit: Option<u64>,
    action: Option<String>,
}

/*
 Retrieves audit entries for administrators with optional action filtering.
 Returns the newest entries first, along with pagination metadata.
 */
 
pub async fn list(
    State(state): State<AppState>,
    _admin: AdminUser,
    Query(q): Query<AuditQuery>,
) -> AppResult<Json<Page<AuditLog>>> {
    let (page, limit, skip) = paging(q.page, q.limit);
    let mut filter = doc! {};
    if let Some(a) = q.action.filter(|a| !a.is_empty()) {
        filter.insert("action", a);
    }
    let total = state.db.audit_logs.count_documents(filter.clone()).await?;
    let cursor = state
        .db
        .audit_logs
        .find(filter)
        .sort(doc! {"created_at": -1})
        .skip(skip)
        .limit(limit as i64)
        .await?;
    Ok(Json(Page { items: collect(cursor).await?, total, page, limit }))
}
