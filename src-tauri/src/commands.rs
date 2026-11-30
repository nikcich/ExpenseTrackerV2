use expense_core::api::{csv_opener, store};
use expense_core::host::HostRef;
use expense_core::model::expense::Expense;
use expense_core::model::response::Response;
use expense_core::share::{self, ReceiveDecision, SharePeer};
use serde_json::Value;
use tauri::{AppHandle, Manager};

fn host(app: &AppHandle) -> HostRef {
    app.state::<HostRef>().inner().clone()
}

#[tauri::command]
pub fn store_set_json_value(app: AppHandle, key: String, value: Value) -> Response {
    store::store_set_json_value(&host(&app), key, value)
}

#[tauri::command]
pub fn store_get_json_value(app: AppHandle, key: String) -> Response {
    store::store_get_json_value(&host(&app), key)
}

#[tauri::command]
pub fn export_all_data(app: AppHandle) -> Response {
    store::export_all_data(&host(&app))
}

#[tauri::command]
pub fn import_all_data(app: AppHandle, data: Value) -> Response {
    store::import_all_data(&host(&app), data)
}

#[tauri::command]
pub fn open_csv_from_path(app: AppHandle, file: String, custom_definitions_json: Option<String>) -> Response {
    csv_opener::open_csv_from_path(&host(&app), file, custom_definitions_json)
}

#[tauri::command]
pub fn parse_csv_from_path(
    app: AppHandle,
    path: String,
    csv_definition_key: String,
    custom_definitions_json: Option<String>,
) -> Response {
    csv_opener::parse_csv_from_path(&host(&app), path, csv_definition_key, custom_definitions_json)
}

#[tauri::command]
pub fn update_expense(app: AppHandle, hash: String, expense: Expense) -> Response {
    csv_opener::update_expense(&host(&app), hash, expense)
}

#[tauri::command]
pub fn update_bulk_expenses(app: AppHandle, hashes: Vec<String>, expenses: Vec<Expense>) -> Response {
    csv_opener::update_bulk_expenses(&host(&app), hashes, expenses)
}

#[tauri::command]
pub fn add_expense_manual(app: AppHandle, expense: Expense) -> Response {
    csv_opener::add_expense_manual(&host(&app), expense)
}

#[tauri::command]
pub fn remove_expense(app: AppHandle, hash: String) -> Response {
    csv_opener::remove_expense(&host(&app), hash)
}

#[tauri::command]
pub fn remove_bulk_expenses(app: AppHandle, hashes: Vec<String>) -> Response {
    csv_opener::remove_bulk_expenses(&host(&app), hashes)
}

#[tauri::command]
pub fn restore_expenses(app: AppHandle, expenses: Vec<Expense>) -> Response {
    csv_opener::restore_expenses(&host(&app), expenses)
}

#[tauri::command]
pub fn save_csv_to_path(app: AppHandle, path: String, content: String) -> Response {
    csv_opener::save_csv_to_path(&host(&app), path, content)
}

#[tauri::command]
pub fn save_binary_to_path(app: AppHandle, path: String, bytes: Vec<u8>) -> Response {
    csv_opener::save_binary_to_path(&host(&app), path, bytes)
}

#[tauri::command]
pub fn read_text_file(app: AppHandle, path: String) -> Response {
    csv_opener::read_text_file(&host(&app), path)
}

#[tauri::command]
pub fn read_csv_preview(app: AppHandle, path: String, rows: usize) -> Response {
    csv_opener::read_csv_preview(&host(&app), path, rows)
}

#[tauri::command]
pub fn preview_csv_parse(app: AppHandle, path: String, definition_json: String) -> Response {
    csv_opener::preview_csv_parse(&host(&app), path, definition_json)
}

#[tauri::command]
pub async fn share_start_receiving(app: AppHandle) -> Response {
    share::share_start_receiving(&host(&app)).await
}

#[tauri::command]
pub fn share_stop_receiving(app: AppHandle) -> Response {
    share::share_stop_receiving(&host(&app))
}

#[tauri::command]
pub fn share_start_discovery(app: AppHandle) -> Response {
    share::share_start_discovery(&host(&app))
}

#[tauri::command]
pub fn share_stop_discovery(app: AppHandle) -> Response {
    share::share_stop_discovery(&host(&app))
}

#[tauri::command]
pub fn share_respond_offer(app: AppHandle, offer_id: String, decision: ReceiveDecision) -> Response {
    share::share_respond_offer(&host(&app), offer_id, decision)
}

#[tauri::command]
pub async fn share_send_data(app: AppHandle, peer: SharePeer, code: String) -> Response {
    share::share_send_data(&host(&app), peer, code).await
}

#[tauri::command]
pub async fn share_test_connection(peer: SharePeer, code: String) -> Response {
    share::share_test_connection(peer, code).await
}

#[tauri::command]
pub fn share_list_backups(app: AppHandle) -> Response {
    share::share_list_backups(&host(&app))
}

#[tauri::command]
pub fn share_restore_backup(app: AppHandle, path: String) -> Response {
    share::share_restore_backup(&host(&app), path)
}
