use super::app_store::ExpenseStore;
use super::kv::KvStore;
use chacha20poly1305::aead::rand_core::RngCore;
use chacha20poly1305::aead::OsRng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

pub const DEFAULT_PROFILE_ID: &str = "default";
pub const SCHEMA_VERSION: u32 = 2;
const DEFAULT_PROFILE_NAME: &str = "Main";
const PROFILES_KEY: &str = "profiles";
const SCHEMA_KEY: &str = "schema_version";
const MAX_NAME_CHARS: usize = 40;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
}

pub fn data_key(profile_id: &str) -> String {
    format!("profile:{profile_id}")
}

pub struct ProfileRegistry {
    kv: Arc<dyn KvStore>,
    write_lock: Mutex<()>,
    stores: Mutex<HashMap<String, Arc<ExpenseStore>>>,
}

fn clean_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the profile a name".to_string());
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(format!("Keep the name under {MAX_NAME_CHARS} characters"));
    }
    Ok(name.to_string())
}

impl ProfileRegistry {
    pub fn open(kv: Arc<dyn KvStore>) -> Result<Self, String> {
        let registry = Self {
            kv,
            write_lock: Mutex::new(()),
            stores: Mutex::new(HashMap::new()),
        };
        registry.ensure_initialized()?;
        Ok(registry)
    }

    pub fn kv(&self) -> &Arc<dyn KvStore> {
        &self.kv
    }

    fn read(&self) -> Vec<Profile> {
        self.kv
            .get(PROFILES_KEY)
            .and_then(|v| serde_json::from_value::<Vec<Profile>>(v).ok())
            .unwrap_or_default()
    }

    fn write(&self, profiles: &[Profile]) -> Result<(), String> {
        self.kv.set(PROFILES_KEY, json!(profiles));
        self.kv.set(SCHEMA_KEY, json!(SCHEMA_VERSION));
        self.kv.save().map_err(|e| format!("Could not save profiles: {e}"))
    }

    fn ensure_initialized(&self) -> Result<(), String> {
        let _guard = self.write_lock.lock().map_err(|_| "profile lock poisoned")?;
        if self.read().is_empty() {
            self.write(&[Profile {
                id: DEFAULT_PROFILE_ID.to_string(),
                name: DEFAULT_PROFILE_NAME.to_string(),
            }])?;
        }
        Ok(())
    }

    pub fn list(&self) -> Vec<Profile> {
        self.read()
    }

    pub fn find(&self, id: &str) -> Option<Profile> {
        self.read().into_iter().find(|p| p.id == id)
    }

    pub fn resolve(&self, requested: Option<&str>) -> Result<Profile, String> {
        let profiles = self.read();
        match requested.filter(|r| !r.is_empty()) {
            None => profiles.into_iter().next().ok_or_else(|| "There are no profiles".to_string()),
            Some(id) => profiles
                .into_iter()
                .find(|p| p.id == id)
                .ok_or_else(|| "That profile no longer exists".to_string()),
        }
    }

    pub fn store(&self, id: &str) -> Result<Arc<ExpenseStore>, String> {
        if self.find(id).is_none() {
            return Err("That profile no longer exists".to_string());
        }
        let mut stores = self.stores.lock().map_err(|_| "profile lock poisoned")?;
        Ok(stores
            .entry(id.to_string())
            .or_insert_with(|| Arc::new(ExpenseStore::new(self.kv.clone(), data_key(id))))
            .clone())
    }

    pub fn create(&self, name: &str) -> Result<Profile, String> {
        let name = clean_name(name)?;
        let _guard = self.write_lock.lock().map_err(|_| "profile lock poisoned")?;
        let mut profiles = self.read();
        if profiles.iter().any(|p| p.name.eq_ignore_ascii_case(&name)) {
            return Err(format!("There is already a profile called {name}"));
        }
        let mut bytes = [0u8; 4];
        OsRng.fill_bytes(&mut bytes);
        let profile = Profile {
            id: format!("p_{}", hex::encode(bytes)),
            name,
        };
        profiles.push(profile.clone());
        self.write(&profiles)?;
        Ok(profile)
    }

    pub fn rename(&self, id: &str, name: &str) -> Result<Profile, String> {
        let name = clean_name(name)?;
        let _guard = self.write_lock.lock().map_err(|_| "profile lock poisoned")?;
        let mut profiles = self.read();
        if profiles.iter().any(|p| p.id != id && p.name.eq_ignore_ascii_case(&name)) {
            return Err(format!("There is already a profile called {name}"));
        }
        let profile = profiles
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or_else(|| "That profile no longer exists".to_string())?;
        profile.name = name;
        let renamed = profile.clone();
        self.write(&profiles)?;
        Ok(renamed)
    }

    pub fn delete(&self, id: &str) -> Result<(), String> {
        let _guard = self.write_lock.lock().map_err(|_| "profile lock poisoned")?;
        let mut profiles = self.read();
        if !profiles.iter().any(|p| p.id == id) {
            return Err("That profile no longer exists".to_string());
        }
        if profiles.len() == 1 {
            return Err("You need at least one profile".to_string());
        }
        profiles.retain(|p| p.id != id);
        self.kv.remove(&data_key(id));
        if let Ok(mut stores) = self.stores.lock() {
            stores.remove(id);
        }
        self.write(&profiles)
    }

    pub fn schema_version(&self) -> u32 {
        self.kv
            .get(SCHEMA_KEY)
            .and_then(|v| v.as_u64())
            .map_or(1, |v| v as u32)
    }

    pub fn raw(&self, key: &str) -> Option<Value> {
        self.kv.get(key)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::kv::FileKv;
    use serde_json::json;

    fn registry() -> (tempfile::TempDir, ProfileRegistry) {
        let dir = tempfile::tempdir().unwrap();
        let kv = Arc::new(FileKv::open(dir.path().join("store.json")).unwrap());
        (dir, ProfileRegistry::open(kv).unwrap())
    }

    #[test]
    fn starts_with_one_default_profile() {
        let (_dir, reg) = registry();
        assert_eq!(
            reg.list(),
            vec![Profile { id: "default".into(), name: "Main".into() }]
        );
        assert_eq!(reg.schema_version(), SCHEMA_VERSION);
        assert_eq!(reg.resolve(None).unwrap().id, "default");
    }

    #[test]
    fn opening_never_touches_legacy_store_data() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("store.json");
        let legacy = json!({"store_data": {"expenses": {"a": {"id": "a"}}}});
        std::fs::write(&path, serde_json::to_vec(&legacy).unwrap()).unwrap();
        let kv: Arc<dyn KvStore> = Arc::new(FileKv::open(&path).unwrap());
        let reg = ProfileRegistry::open(kv.clone()).unwrap();
        assert_eq!(kv.get("store_data"), legacy.get("store_data").cloned());
        assert!(reg.store("default").unwrap().get_all_store_data().is_null());
    }

    #[test]
    fn profile_data_is_isolated() {
        let (_dir, reg) = registry();
        let mom = reg.create("Mom").unwrap();
        reg.store("default").unwrap().set_json_value("budgets", json!(["dad"])).unwrap();
        reg.store(&mom.id).unwrap().set_json_value("budgets", json!(["mom"])).unwrap();
        assert_eq!(reg.store("default").unwrap().get_json_value("budgets").unwrap(), Some(json!(["dad"])));
        assert_eq!(reg.store(&mom.id).unwrap().get_json_value("budgets").unwrap(), Some(json!(["mom"])));
    }

    #[test]
    fn names_are_validated_and_unique() {
        let (_dir, reg) = registry();
        assert!(reg.create("   ").is_err());
        assert!(reg.create(&"x".repeat(41)).is_err());
        reg.create("Mom").unwrap();
        assert!(reg.create("mom").is_err());
        let kid = reg.create("Kid").unwrap();
        assert!(reg.rename(&kid.id, "MOM").is_err());
        assert_eq!(reg.rename(&kid.id, "  Child 1 ").unwrap().name, "Child 1");
        assert_eq!(reg.rename("default", "Main").unwrap().name, "Main");
    }

    #[test]
    fn deleting_removes_data_and_keeps_at_least_one_profile() {
        let (_dir, reg) = registry();
        assert!(reg.delete("default").is_err());
        let mom = reg.create("Mom").unwrap();
        reg.store(&mom.id).unwrap().set_json_value("budgets", json!([1])).unwrap();
        reg.delete(&mom.id).unwrap();
        assert!(reg.find(&mom.id).is_none());
        assert!(reg.kv().get(&data_key(&mom.id)).is_none());
        assert!(reg.store(&mom.id).is_err());
        assert!(reg.delete(&mom.id).is_err());
    }

    #[test]
    fn unknown_profile_is_an_error_not_a_fallback() {
        let (_dir, reg) = registry();
        assert!(reg.resolve(Some("nope")).is_err());
        assert!(reg.store("nope").is_err());
        assert_eq!(reg.resolve(Some("")).unwrap().id, "default");
    }

    #[test]
    fn survives_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("store.json");
        let mom_id;
        {
            let reg = ProfileRegistry::open(Arc::new(FileKv::open(&path).unwrap())).unwrap();
            let mom = reg.create("Mom").unwrap();
            mom_id = mom.id.clone();
            reg.store(&mom.id).unwrap().set_json_value("budgets", json!([7])).unwrap();
        }
        let reg = ProfileRegistry::open(Arc::new(FileKv::open(&path).unwrap())).unwrap();
        assert_eq!(reg.list().len(), 2);
        assert_eq!(reg.store(&mom_id).unwrap().get_json_value("budgets").unwrap(), Some(json!([7])));
    }
}
