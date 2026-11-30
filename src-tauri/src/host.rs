use expense_core::host::Host;
use expense_core::share::ShareState;
use expense_core::store::app_store::ExpenseStore;
use expense_core::store::kv::KvStore;
use serde_json::{json, Value};
use std::error::Error as StdError;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_store::Store;

pub struct TauriKv(Arc<Store<Wry>>);

impl TauriKv {
    pub fn new(store: Arc<Store<Wry>>) -> Self {
        Self(store)
    }
}

impl KvStore for TauriKv {
    fn get(&self, key: &str) -> Option<Value> {
        self.0.get(key)
    }

    fn set(&self, key: &str, value: Value) {
        self.0.set(key, value);
    }

    fn save(&self) -> Result<(), Box<dyn StdError>> {
        self.0.save()?;
        Ok(())
    }
}

pub struct TauriHost {
    app: AppHandle,
    store: ExpenseStore,
    share: ShareState,
}

impl TauriHost {
    pub fn new(app: AppHandle, store: ExpenseStore) -> Self {
        Self {
            app,
            store,
            share: ShareState::default(),
        }
    }
}

impl Host for TauriHost {
    fn store(&self) -> &ExpenseStore {
        &self.store
    }

    fn share_state(&self) -> &ShareState {
        &self.share
    }

    fn emit_store_changed(&self, key: &str) {
        let _ = self.app.emit("store-changed", json!({ "key": key }));
    }

    fn emit_share_event(&self, event: Value) {
        let _ = self.app.emit("share-event", event);
    }

    fn app_data_dir(&self) -> Result<PathBuf, String> {
        self.app.path().app_data_dir().map_err(|e| e.to_string())
    }

    fn download_dir(&self) -> Option<PathBuf> {
        self.app.path().download_dir().ok()
    }

    fn runtime(&self) -> tokio::runtime::Handle {
        tauri::async_runtime::handle().inner().clone()
    }
}
