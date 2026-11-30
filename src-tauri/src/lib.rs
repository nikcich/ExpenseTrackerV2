mod commands;
mod host;

use expense_core::config;
use expense_core::host::HostRef;
use expense_core::store::app_store::ExpenseStore;
use std::sync::Arc;
use tauri::Manager;
use tauri_plugin_store::StoreExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .setup(|app| {
            let store = app
                .store("store.json")
                .map_err(|e| format!("Failed to load store: {}", e))?;

            let expense_store = ExpenseStore::new(Arc::new(host::TauriKv::new(store)));
            let host: HostRef = Arc::new(host::TauriHost::new(app.handle().clone(), expense_store));
            app.manage(host);

            let main_window = app
                .get_webview_window("main")
                .expect("Failed to get main window");
            main_window
                .set_title(config::WINDOW_TITLE)
                .expect("Failed to set window title");

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::store_set_json_value,
            commands::store_get_json_value,
            commands::export_all_data,
            commands::import_all_data,
            commands::open_csv_from_path,
            commands::parse_csv_from_path,
            commands::update_expense,
            commands::update_bulk_expenses,
            commands::add_expense_manual,
            commands::remove_expense,
            commands::remove_bulk_expenses,
            commands::restore_expenses,
            commands::save_csv_to_path,
            commands::save_binary_to_path,
            commands::read_text_file,
            commands::read_csv_preview,
            commands::preview_csv_parse,
            commands::share_start_receiving,
            commands::share_stop_receiving,
            commands::share_start_discovery,
            commands::share_stop_discovery,
            commands::share_send_data,
            commands::share_test_connection,
            commands::share_restore_backup,
            commands::share_list_backups,
            commands::share_respond_offer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
