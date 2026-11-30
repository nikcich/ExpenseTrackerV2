use store::app_store::ExpenseStore;
use tauri::Manager;
use tauri_plugin_store::StoreExt;

mod api;
mod config;
pub mod definition;
mod model;
pub mod service;
mod share;
mod store;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .manage(share::ShareState::default())
        .setup(|app| {
            // Load the store
            let store = app
                .store("store.json")
                .map_err(|e| format!("Failed to load store: {}", e))?;

            // Initialize the store for backend
            let expense_store = ExpenseStore::new(store);

            // Get main window via AppHandle hello world
            let app_handle = app.handle();
            let main_window = app_handle
                .get_webview_window("main")
                .expect("Failed to get main window");

            // Set title
            main_window
                .set_title(config::WINDOW_TITLE)
                .expect("Failed to set window title");

            // Make the store available to commands
            app.manage(expense_store);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            api::store::store_set_json_value,
            api::store::store_get_json_value,
            api::store::export_all_data,
            api::store::import_all_data,
            api::csv_opener::open_csv_from_path,
            api::csv_opener::parse_csv_from_path,
            api::csv_opener::update_expense,
            api::csv_opener::update_bulk_expenses,
            api::csv_opener::add_expense_manual,
            api::csv_opener::remove_expense,
            api::csv_opener::remove_bulk_expenses,
            api::csv_opener::restore_expenses,
            api::csv_opener::save_csv_to_path,
            api::csv_opener::save_binary_to_path,
            api::csv_opener::read_text_file,
            api::csv_opener::read_csv_preview,
            api::csv_opener::preview_csv_parse,
            share::share_start_receiving,
            share::share_stop_receiving,
            share::share_start_discovery,
            share::share_stop_discovery,
            share::share_send_data,
            share::share_test_connection,
            share::share_restore_backup,
            share::share_list_backups,
            share::share_respond_offer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
