mod commands;
mod host;

use expense_core::config;
use expense_core::host::HostRef;
use expense_core::store::profiles::ProfileRegistry;
use std::sync::Arc;
use tauri::Manager;
use tauri_plugin_store::StoreExt;

// WebKitGTK's DMA-BUF renderer hangs the web process inside the proprietary NVIDIA driver,
// freezing the UI; fall back to the shared-memory renderer there unless the user chose otherwise.
#[cfg(target_os = "linux")]
fn avoid_nvidia_webkit_hang() {
    let nvidia = std::path::Path::new("/proc/driver/nvidia").exists();
    if nvidia && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    avoid_nvidia_webkit_hang();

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
