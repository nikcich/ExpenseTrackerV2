use crate::host::{HostRef, Scope};
use crate::share::protocol::TransferSummary;
use crate::share::transfer::{self, BackupReason};
use crate::share::merge;
use crate::store::app_store::STORE_DATA_KEY;
use crate::store::profiles::Profile;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;

const STATE_KEY: &str = "migration_state";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MigratedInfo {
    pub at: String,
    pub profile_id: String,
    pub profile_name: String,
    pub expenses: usize,
    #[serde(default)]
    pub legacy_removed: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LegacyState {
    pub present: bool,
    pub summary: Option<TransferSummary>,
    pub migrated: Option<MigratedInfo>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MigrationResult {
    pub message: String,
    pub backup_path: String,
    pub profile_id: String,
    pub profile_name: String,
}

pub enum Target {
    Existing(String),
    New(String),
}

fn legacy_data(host: &HostRef) -> Option<Value> {
    host.registry()
        .raw(STORE_DATA_KEY)
        .filter(|v| v.as_object().is_some_and(|o| !o.is_empty()))
}

fn migrated_info(host: &HostRef) -> Option<MigratedInfo> {
    host.registry()
        .raw(STATE_KEY)
        .and_then(|v| serde_json::from_value(v).ok())
}

pub fn legacy_state(host: &HostRef) -> LegacyState {
    let data = legacy_data(host);
    LegacyState {
        present: data.is_some(),
        summary: data.as_ref().map(transfer::summarize),
        migrated: migrated_info(host),
    }
}

fn save_state(host: &HostRef, info: &MigratedInfo) -> Result<(), String> {
    let kv = host.registry().kv();
    kv.set(STATE_KEY, json!(info));
    kv.save().map_err(|e| format!("Could not save migration status: {e}"))
}

fn merged_with_legacy(current: &Value, legacy: &Value) -> Result<(Value, merge::MergeSummary), String> {
    let (mut next, summary) = merge::merge(current, legacy);
    if let Some(obj) = next.as_object_mut() {
        for key in merge::LOCAL_ONLY_KEYS {
            if !obj.contains_key(key) {
                if let Some(value) = legacy.get(key) {
                    obj.insert(key.to_string(), value.clone());
                }
            }
        }
    }
    merge::verify_superset(legacy, &next)?;
    Ok((next, summary))
}

pub fn migrate(host: &HostRef, target: Target) -> Result<MigrationResult, String> {
    let legacy = legacy_data(host).ok_or("There is no data from a previous version to migrate")?;
    let registry = host.registry();

    let (profile, created): (Profile, bool) = match target {
        Target::Existing(id) => (registry.resolve(Some(&id))?, false),
        Target::New(name) => (registry.create(&name)?, true),
    };

    let outcome = (|| -> Result<(MigrationResult, Value, Value), String> {
        let scope = Scope::new(host, Some(&profile.id))?;
        let current = scope.store().get_all_store_data();
        let (next, summary) = merged_with_legacy(&current, &legacy)?;
        let backup_path = transfer::backup_current(&scope, BackupReason::Migration)?;
        scope
            .store()
            .replace_all_store_data(&next)
            .map_err(|e| format!("Could not save the migrated data: {e}"))?;
        Ok((
            MigrationResult {
                message: summary.describe(),
                backup_path,
                profile_id: profile.id.clone(),
                profile_name: profile.name.clone(),
            },
            current,
            next,
        ))
    })();

    let (result, current, next) = match outcome {
        Ok(v) => v,
        Err(e) => {
            if created {
                let _ = registry.delete(&profile.id);
            }
            return Err(e);
        }
    };

    let expenses = next
        .get("expenses")
        .and_then(Value::as_object)
        .map_or(0, |e| e.len());
    save_state(
        host,
        &MigratedInfo {
            at: chrono::Local::now().to_rfc3339(),
            profile_id: profile.id.clone(),
            profile_name: profile.name.clone(),
            expenses,
            legacy_removed: false,
        },
    )?;

    let keys: BTreeSet<&String> = [&current, &next]
        .iter()
        .filter_map(|v| v.as_object())
        .flat_map(|o| o.keys())
        .collect();
    for key in keys {
        host.emit_store_changed(&profile.id, key);
    }
    host.emit_store_changed("*", "profiles");
    Ok(result)
}

pub fn remove_legacy(host: &HostRef) -> Result<String, String> {
    let mut info = migrated_info(host).ok_or("Migrate your data first, then you can remove the old copy")?;
    let legacy = legacy_data(host).ok_or("The old data is already gone")?;

    let dir = host.app_data_dir()?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not open {}: {e}", dir.display()))?;
    let path = dir.join(format!(
        "legacy-archive-{}.json",
        chrono::Local::now().format("%Y%m%d-%H%M%S")
    ));
    let bytes = serde_json::to_vec(&json!({ "version": 1, "data": legacy })).map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| format!("Could not write the archive: {e}"))?;

    let kv = host.registry().kv();
    kv.remove(STORE_DATA_KEY);
    info.legacy_removed = true;
    kv.set(STATE_KEY, json!(info));
    kv.save().map_err(|e| format!("Could not save: {e}"))?;
    host.emit_store_changed("*", "profiles");
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::testing::TestHost;

    fn expense(id: &str, date: &str) -> Value {
        json!({"id": id, "description": id, "amount": 10.0, "tags": [], "date": date})
    }

    fn legacy_file(path: &std::path::Path) {
        let legacy = json!({
            "store_data": {
                "expenses": { "a": expense("a", "2025-01-02T00:00:00"), "b": expense("b", "2025-02-03T00:00:00") },
                "budgets": { "x": {"id": "x"} },
                "forecast_config": {"startBalance": 5},
                "settings": {"compactAmounts": true},
                "charts_layout": {"modes": {}},
                "import_history": ["2025-01-05"]
            }
        });
        std::fs::write(path, serde_json::to_vec(&legacy).unwrap()).unwrap();
    }

    fn host_with_legacy() -> HostRef {
        TestHost::with_file(legacy_file)
    }

    fn data(host: &HostRef, profile: &str) -> Value {
        host.registry().store(profile).unwrap().get_all_store_data()
    }

    #[test]
    fn a_fresh_install_has_nothing_to_migrate() {
        let host: HostRef = TestHost::new();
        let state = legacy_state(&host);
        assert!(!state.present && state.summary.is_none() && state.migrated.is_none());
        assert!(migrate(&host, Target::Existing("default".into())).is_err());
    }

    #[test]
    fn detects_and_summarizes_old_data_without_touching_it() {
        let host = host_with_legacy();
        let state = legacy_state(&host);
        assert!(state.present);
        let summary = state.summary.unwrap();
        assert_eq!(summary.expenses, 2);
        assert_eq!(summary.first_date.as_deref(), Some("2025-01-02"));
        assert!(data(&host, "default").is_null());
    }

    #[test]
    fn migrates_into_an_existing_profile_and_keeps_the_original() {
        let host = host_with_legacy();
        let result = migrate(&host, Target::Existing("default".into())).unwrap();
        assert_eq!(result.profile_id, "default");
        assert!(std::path::Path::new(&result.backup_path).exists());

        let migrated = data(&host, "default");
        assert_eq!(migrated["expenses"].as_object().unwrap().len(), 2);
        assert_eq!(migrated["forecast_config"], json!({"startBalance": 5}));
        assert_eq!(migrated["settings"], json!({"compactAmounts": true}));
        assert_eq!(migrated["charts_layout"], json!({"modes": {}}));
        assert!(host.registry().raw("store_data").is_some());

        let state = legacy_state(&host);
        assert!(state.present);
        let info = state.migrated.unwrap();
        assert_eq!((info.profile_id.as_str(), info.expenses, info.legacy_removed), ("default", 2, false));
    }

    #[test]
    fn migrates_into_a_new_named_profile() {
        let host = host_with_legacy();
        let result = migrate(&host, Target::New("Dad".into())).unwrap();
        assert_eq!(result.profile_name, "Dad");
        assert_eq!(data(&host, &result.profile_id)["expenses"].as_object().unwrap().len(), 2);
        assert!(data(&host, "default").is_null());
        assert_eq!(host.registry().list().len(), 2);
    }

    #[test]
    fn merges_with_existing_data_and_is_safe_to_repeat() {
        let host = host_with_legacy();
        let store = host.registry().store("default").unwrap();
        store
            .set_json_value("expenses", json!({ "c": expense("c", "2025-03-04T00:00:00"), "a": expense("a", "2025-01-02T00:00:00") }))
            .unwrap();
        store.set_json_value("settings", json!({"compactAmounts": false})).unwrap();

        migrate(&host, Target::Existing("default".into())).unwrap();
        let first = data(&host, "default");
        assert_eq!(first["expenses"].as_object().unwrap().len(), 3);
        assert_eq!(first["settings"], json!({"compactAmounts": false}));

        let again = migrate(&host, Target::Existing("default".into())).unwrap();
        assert!(again.message.starts_with("Added 0 expenses"), "{}", again.message);
        assert_eq!(data(&host, "default")["expenses"].as_object().unwrap().len(), 3);
    }

    #[test]
    fn a_bad_request_changes_nothing() {
        let host = host_with_legacy();
        assert!(migrate(&host, Target::New("  ".into())).is_err());
        assert!(migrate(&host, Target::Existing("nope".into())).is_err());
        assert_eq!(host.registry().list().len(), 1);
        assert!(legacy_state(&host).migrated.is_none());
    }

    #[test]
    fn announces_what_changed() {
        let host = TestHost::with_file(legacy_file);
        let dyn_host: HostRef = host.clone();
        migrate(&dyn_host, Target::Existing("default".into())).unwrap();
        let events = host.store_events.lock().unwrap().clone();
        assert!(events.contains(&("default".to_string(), "expenses".to_string())));
        assert!(events.contains(&("*".to_string(), "profiles".to_string())));
    }

    #[test]
    fn removing_the_old_copy_needs_a_migration_first_and_keeps_an_archive() {
        let host = host_with_legacy();
        assert!(remove_legacy(&host).is_err());
        migrate(&host, Target::Existing("default".into())).unwrap();
        let archive = remove_legacy(&host).unwrap();
        assert!(std::path::Path::new(&archive).exists());
        let kept: Value = serde_json::from_slice(&std::fs::read(archive).unwrap()).unwrap();
        assert_eq!(kept["data"]["expenses"].as_object().unwrap().len(), 2);

        let state = legacy_state(&host);
        assert!(!state.present);
        assert!(state.migrated.unwrap().legacy_removed);
        assert_eq!(data(&host, "default")["expenses"].as_object().unwrap().len(), 2);
        assert!(remove_legacy(&host).is_err());
    }
}
