use crate::share::ShareState;
use crate::store::app_store::ExpenseStore;
use std::path::PathBuf;
use std::sync::Arc;

pub trait Host: Send + Sync + 'static {
    fn store(&self) -> &ExpenseStore;
    fn share_state(&self) -> &ShareState;
    fn emit_store_changed(&self, key: &str);
    fn emit_share_event(&self, event: serde_json::Value);
    fn app_data_dir(&self) -> Result<PathBuf, String>;
    fn download_dir(&self) -> Option<PathBuf>;
    fn runtime(&self) -> tokio::runtime::Handle;

    fn resolve_user_path(&self, path: &str) -> Result<String, String> {
        Ok(path.to_string())
    }
}

pub type HostRef = Arc<dyn Host>;
