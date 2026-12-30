//! Package search, as JSON for the `wafer` CLI.

use wafer_run::{Context, Message, OutputStream};

use crate::blocks::registry::{db, routes::resp};

/// GET /registry/search — JSON envelope `{ packages, total, query, page, page_size }`.
///
/// Query params:
/// - `q` — optional text that a package's `name` contains, letter case
///   ignored.
/// - `page` — 1-based, defaults to 1.
///
/// Page size is fixed at 20 rows.
pub async fn get(ctx: &dyn Context, msg: &Message) -> OutputStream {
    let q_raw = msg.query("q");
    let q: Option<&str> = if q_raw.is_empty() { None } else { Some(q_raw) };
    let page: i64 = {
        let raw = msg.query("page");
        if raw.is_empty() {
            1
        } else {
            raw.parse().unwrap_or(1)
        }
    };
    let per_page: u32 = 20;

    match db::list_packages(ctx, q, page, per_page).await {
        Ok((packages, total)) => resp::ok_json(&serde_json::json!({
            "packages": packages,
            "total": total,
            "query": q.unwrap_or(""),
            "page": page,
            "page_size": per_page,
        })),
        Err(e) => resp::internal(&e.to_string()),
    }
}
