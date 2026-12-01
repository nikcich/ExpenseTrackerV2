mod commands;
mod host;

use expense_core::config;
use expense_core::host::HostRef;
use expense_core::store::profiles::ProfileRegistry;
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

            let registry = ProfileRegistry::open(Arc::new(host::TauriKv::new(store)))
                .map_err(|e| format!("Failed to open profiles: {}", e))?;
            let host: HostRef = Arc::new(host::TauriHost::new(app.handle().clone(), registry));
            app.manage(host);

            let main_window = app
                .get_webview_window("main")
                .expect("Failed to get main window");
            main_window
                .set_title(config::WINDOW_TITLE)
                .expect("Failed to set window title");

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![commands::core_invoke])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
