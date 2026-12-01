use crate::share::ShareState;
use crate::store::app_store::ExpenseStore;
use crate::store::profiles::{ProfileRegistry, DEFAULT_PROFILE_ID};
use std::path::PathBuf;
use std::sync::Arc;

pub trait Host: Send + Sync + 'static {
    fn registry(&self) -> &ProfileRegistry;
    fn share_state(&self) -> &ShareState;
    /// `profile` is the affected profile id, or `"*"` for changes that affect everyone
    /// (such as the list of profiles).
    fn emit_store_changed(&self, profile: &str, key: &str);
    fn emit_share_event(&self, event: serde_json::Value);
    fn app_data_dir(&self) -> Result<PathBuf, String>;
    fn download_dir(&self) -> Option<PathBuf>;
    fn runtime(&self) -> tokio::runtime::Handle;

    fn resolve_user_path(&self, path: &str) -> Result<String, String> {
        Ok(path.to_string())
    }
}

pub type HostRef = Arc<dyn Host>;

#[derive(Clone)]
pub struct Scope {
    host: HostRef,
    profile: Arc<str>,
    store: Arc<ExpenseStore>,
}

impl Scope {
    pub fn new(host: &HostRef, profile: Option<&str>) -> Result<Self, String> {
        let resolved = host.registry().resolve(profile)?;
        let store = host.registry().store(&resolved.id)?;
        Ok(Self {
            host: host.clone(),
            profile: Arc::from(resolved.id.as_str()),
            store,
        })
    }

    pub fn host(&self) -> &HostRef {
        &self.host
    }

    pub fn profile(&self) -> &str {
        &self.profile
    }

    pub fn profile_name(&self) -> String {
        self.host
            .registry()
            .find(&self.profile)
            .map(|p| p.name)
            .unwrap_or_default()
    }

    pub fn is_default_profile(&self) -> bool {
        &*self.profile == DEFAULT_PROFILE_ID
    }

    pub fn store(&self) -> &ExpenseStore {
        &self.store
    }

    pub fn notify(&self, key: &str) {
        self.host.emit_store_changed(&self.profile, key);
    }

    pub fn share_state(&self) -> &ShareState {
        self.host.share_state()
    }

    pub fn emit_share_event(&self, event: serde_json::Value) {
        self.host.emit_share_event(event);
    }

    pub fn app_data_dir(&self) -> Result<PathBuf, String> {
        self.host.app_data_dir()
    }

    pub fn download_dir(&self) -> Option<PathBuf> {
        self.host.download_dir()
    }

    pub fn runtime(&self) -> tokio::runtime::Handle {
        self.host.runtime()
    }

    pub fn resolve_user_path(&self, path: &str) -> Result<String, String> {
        self.host.resolve_user_path(path)
    }
}

#[cfg(test)]
pub mod testing {
    use super::*;
    use crate::store::kv::FileKv;
    use serde_json::Value;
    use std::sync::Mutex;

    pub struct TestHost {
        dir: tempfile::TempDir,
        registry: ProfileRegistry,
        share: ShareState,
        pub store_events: Mutex<Vec<(String, String)>>,
        pub share_events: Mutex<Vec<Value>>,
    }

    impl TestHost {
        pub fn new() -> Arc<Self> {
            Self::with_file(|_| {})
        }

        pub fn with_file(prepare: impl FnOnce(&std::path::Path)) -> Arc<Self> {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("store.json");
            prepare(&path);
            let kv = Arc::new(FileKv::open(&path).unwrap());
            Arc::new(Self {
                registry: ProfileRegistry::open(kv).unwrap(),
                dir,
                share: ShareState::default(),
                store_events: Mutex::default(),
                share_events: Mutex::default(),
            })
        }

        pub fn path(&self) -> PathBuf {
            self.dir.path().to_path_buf()
        }
    }

    impl Host for TestHost {
        fn registry(&self) -> &ProfileRegistry {
            &self.registry
        }
        fn share_state(&self) -> &ShareState {
            &self.share
        }
        fn emit_store_changed(&self, profile: &str, key: &str) {
            self.store_events.lock().unwrap().push((profile.to_string(), key.to_string()));
        }
        fn emit_share_event(&self, event: Value) {
            self.share_events.lock().unwrap().push(event);
        }
        fn app_data_dir(&self) -> Result<PathBuf, String> {
            Ok(self.dir.path().to_path_buf())
        }
        fn download_dir(&self) -> Option<PathBuf> {
            Some(self.dir.path().join("downloads"))
        }
        fn runtime(&self) -> tokio::runtime::Handle {
            tokio::runtime::Handle::current()
        }
    }
}
