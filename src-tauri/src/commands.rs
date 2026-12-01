use expense_core::api::dispatch::dispatch;
use expense_core::host::HostRef;
use expense_core::model::response::{Response, Status};
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

#[tauri::command]
pub async fn core_invoke(
    app: AppHandle,
    command: String,
    args: Option<Value>,
    profile: Option<String>,
) -> Response {
    let host: HostRef = app.state::<HostRef>().inner().clone();
    let args = args.unwrap_or_else(|| json!({}));
    match dispatch(&host, profile.as_deref(), &command, &args).await {
        Some(response) => response,
        None => Response::new(
            Status::NotFound,
            format!("Unknown command: {command}"),
            Option::<()>::None,
        ),
    }
}
