use expense_core::host::Host;
use expense_core::share::ShareState;
use expense_core::store::profiles::ProfileRegistry;
use expense_core::store::kv::FileKv;
use serde_json::Value;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use tokio::sync::broadcast;

#[derive(Clone, Debug)]
pub enum ServerEvent {
    StoreChanged { profile: String, key: String },
    Share(Value),
}

pub struct WebHost {
    registry: ProfileRegistry,
    share: ShareState,
    events: broadcast::Sender<ServerEvent>,
    data_dir: PathBuf,
    uploads_dir: PathBuf,
    runtime: tokio::runtime::Handle,
}

impl WebHost {
    pub fn open(data_dir: PathBuf) -> Result<Self, String> {
        std::fs::create_dir_all(&data_dir).map_err(|e| format!("Cannot create {}: {e}", data_dir.display()))?;
        let uploads_dir = data_dir.join("uploads");
        std::fs::create_dir_all(&uploads_dir).map_err(|e| format!("Cannot create {}: {e}", uploads_dir.display()))?;
        let uploads_dir = uploads_dir.canonicalize().map_err(|e| e.to_string())?;

        let kv = FileKv::open(data_dir.join("store.json"))?;
        let (events, _) = broadcast::channel(256);
        Ok(Self {
            registry: ProfileRegistry::open(Arc::new(kv))?,
            share: ShareState::default(),
            events,
            data_dir,
            uploads_dir,
            runtime: tokio::runtime::Handle::current(),
        })
    }

    pub fn subscribe(&self) -> broadcast::Receiver<ServerEvent> {
        self.events.subscribe()
    }

    pub fn uploads_dir(&self) -> &Path {
        &self.uploads_dir
    }

    #[cfg(test)]
    pub fn app_data_dir_for_tests(&self) -> &Path {
        &self.data_dir
    }
}

impl Host for WebHost {
    fn registry(&self) -> &ProfileRegistry {
        &self.registry
    }

    fn share_state(&self) -> &ShareState {
        &self.share
    }

    fn emit_store_changed(&self, profile: &str, key: &str) {
        let _ = self.events.send(ServerEvent::StoreChanged {
            profile: profile.to_string(),
            key: key.to_string(),
        });
    }

    fn emit_share_event(&self, event: Value) {
        let _ = self.events.send(ServerEvent::Share(event));
    }

    fn app_data_dir(&self) -> Result<PathBuf, String> {
        Ok(self.data_dir.clone())
    }

    fn download_dir(&self) -> Option<PathBuf> {
        Some(self.data_dir.join("received"))
    }

    fn runtime(&self) -> tokio::runtime::Handle {
        self.runtime.clone()
    }

    fn resolve_user_path(&self, path: &str) -> Result<String, String> {
        const NOT_AVAILABLE: &str = "That file isn't available";
        let requested = Path::new(path);
        if requested.components().any(|c| matches!(c, Component::ParentDir)) {
            return Err(NOT_AVAILABLE.to_string());
        }
        let name = requested.file_name().ok_or(NOT_AVAILABLE)?;
        let parent = requested.parent().ok_or(NOT_AVAILABLE)?;

        let folder = if parent.as_os_str().is_empty() {
            self.uploads_dir.clone()
        } else if parent == self.uploads_dir || parent.parent() == Some(self.uploads_dir.as_path()) {
            parent.to_path_buf()
        } else {
            return Err(NOT_AVAILABLE.to_string());
        };
        Ok(folder.join(name).to_string_lossy().into_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host() -> (tempfile::TempDir, WebHost) {
        let dir = tempfile::tempdir().unwrap();
        let rt = tokio::runtime::Builder::new_current_thread().build().unwrap();
        let host = rt.block_on(async { WebHost::open(dir.path().to_path_buf()).unwrap() });
        (dir, host)
    }

    #[test]
    fn only_files_inside_uploads_resolve() {
        let (_dir, host) = host();
        let inside = host.uploads_dir().join("a.csv");
        assert!(host.resolve_user_path(inside.to_str().unwrap()).is_ok());
        assert!(host.resolve_user_path("a.csv").is_ok());
        let nested = host.uploads_dir().join("abc123").join("bank.csv");
        assert!(host.resolve_user_path(nested.to_str().unwrap()).is_ok());
        let too_deep = host.uploads_dir().join("a").join("b").join("bank.csv");
        assert!(host.resolve_user_path(too_deep.to_str().unwrap()).is_err());
        assert!(host.resolve_user_path("/etc/passwd").is_err());
        assert!(host.resolve_user_path("../store.json").is_err());
        let sneaky = format!("{}/../store.json", host.uploads_dir().display());
        assert!(host.resolve_user_path(&sneaky).is_err());
        assert!(host.resolve_user_path("").is_err());
    }
}
