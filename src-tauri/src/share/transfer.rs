use super::merge;
use super::protocol::TransferSummary;
use crate::api::events::notify_store_changed;
use crate::api::store::{ExportPayload, EXPORT_VERSION};
use crate::store::app_store::ExpenseStore;
use serde::Deserialize;
use serde_json::Value;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const CHUNK_BYTES: usize = 256 * 1024;
pub const MAX_PAYLOAD_BYTES: u64 = 512 * 1024 * 1024;

const BACKUP_DIR: &str = "share-backups";
const BACKUPS_TO_KEEP: usize = 5;

#[derive(Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum ReceiveDecision {
    Decline,
    Merge,
    Replace,
}

pub struct Outgoing {
    pub bytes: Vec<u8>,
    pub summary: TransferSummary,
}

pub struct Applied {
    pub message: String,
    pub backup_path: String,
}

pub fn build_outgoing(app: &AppHandle) -> Result<Outgoing, String> {
    let data = merge::strip_local(&app.state::<ExpenseStore>().get_all_store_data());
    let summary_without_size = summarize(&data);
    let bytes = serde_json::to_vec(&ExportPayload {
        version: EXPORT_VERSION,
        data,
    })
    .map_err(|e| e.to_string())?;
    Ok(Outgoing {
        summary: TransferSummary {
            bytes: bytes.len() as u64,
            ..summary_without_size
        },
        bytes,
    })
}

fn summarize(data: &Value) -> TransferSummary {
    let obj = data.as_object().cloned().unwrap_or_default();
    let expenses = obj.get("expenses").and_then(Value::as_object);
    let dates: Vec<&str> = expenses
        .map(|e| {
            e.values()
                .filter_map(|x| x.get("date").and_then(Value::as_str))
                .collect()
        })
        .unwrap_or_default();
    let day = |d: &&str| d.get(..10).unwrap_or(d).to_string();

    let other_records = obj
        .iter()
        .filter(|(k, _)| k.as_str() != "expenses" && k.as_str() != "import_history")
        .map(|(_, v)| match v {
            Value::Object(o) if o.values().all(Value::is_object) => o.len(),
            Value::Array(a) if a.iter().all(Value::is_object) => a.len(),
            _ => 0,
        })
        .sum();

    TransferSummary {
        expenses: expenses.map_or(0, |e| e.len()),
        other_records,
        first_date: dates.iter().min().map(day),
        last_date: dates.iter().max().map(day),
        bytes: 0,
    }
}

pub fn parse_incoming(bytes: &[u8]) -> Result<ExportPayload, String> {
    let payload: ExportPayload =
        serde_json::from_slice(bytes).map_err(|e| format!("Received data is invalid: {e}"))?;
    if payload.version > EXPORT_VERSION {
        return Err(format!(
            "The sender's app is newer (data version {}). Update this app and try again.",
            payload.version
        ));
    }
    Ok(payload)
}

pub fn apply(app: &AppHandle, incoming: &Value, decision: ReceiveDecision) -> Result<Applied, String> {
    let store = app.state::<ExpenseStore>();
    let current = store.get_all_store_data();
    let backup_path = write_backup(app, &current)?;

    let (next, message) = match decision {
        ReceiveDecision::Merge => {
            let (next, summary) = merge::merge(&current, incoming);
            (next, summary.describe())
        }
        ReceiveDecision::Replace => {
            let next = merge::replace(&current, incoming);
            let message = merge::describe_replace(&next);
            (next, message)
        }
        ReceiveDecision::Decline => return Err("Nothing to apply".to_string()),
    };

    commit(app, &current, &next)?;
    Ok(Applied {
        message,
        backup_path: backup_path.to_string_lossy().into_owned(),
    })
}

pub fn restore_backup(app: &AppHandle, path: &str) -> Result<(), String> {
    let requested = Path::new(path)
        .canonicalize()
        .map_err(|_| "That backup no longer exists".to_string())?;
    let dir = backup_dir(app)?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if requested.parent() != Some(dir.as_path()) {
        return Err("Not a share backup".to_string());
    }

    let bytes = std::fs::read(&requested).map_err(|e| e.to_string())?;
    let payload = parse_incoming(&bytes)?;
    let current = app.state::<ExpenseStore>().get_all_store_data();
    let next = merge::replace(&current, &payload.data);
    commit(app, &current, &next)
}

fn commit(app: &AppHandle, current: &Value, next: &Value) -> Result<(), String> {
    app.state::<ExpenseStore>()
        .replace_all_store_data(next)
        .map_err(|e| format!("Could not save data: {e}"))?;

    let keys: BTreeSet<&String> = [current, next]
        .iter()
        .filter_map(|v| v.as_object())
        .flat_map(|o| o.keys())
        .collect();
    for key in keys {
        notify_store_changed(app, key);
    }
    Ok(())
}

fn backup_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(BACKUP_DIR);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create backup folder: {e}"))?;
    Ok(dir)
}

fn write_backup(app: &AppHandle, current: &Value) -> Result<PathBuf, String> {
    let dir = backup_dir(app)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S-%3f");
    let path = dir.join(format!("before-share-{stamp}.json"));
    let bytes = serde_json::to_vec(&ExportPayload {
        version: EXPORT_VERSION,
        data: current.clone(),
    })
    .map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| format!("Could not write backup: {e}"))?;
    prune_backups(&dir);
    Ok(path)
}

fn prune_backups(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("before-share-") && n.ends_with(".json"))
        })
        .collect();
    files.sort();
    let excess = files.len().saturating_sub(BACKUPS_TO_KEEP);
    for old in files.into_iter().take(excess) {
        let _ = std::fs::remove_file(old);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn summarize_counts_expenses_dates_and_records() {
        let data = json!({
            "expenses": {
                "a": { "date": "2025-03-04T00:00:00" },
                "b": { "date": "2024-01-02T00:00:00" },
            },
            "budgets": { "x": { "id": "x" }, "y": { "id": "y" } },
            "custom_csv_definitions": [{ "id": "c" }],
            "import_history": ["2025-01-01"],
            "forecast_config": { "startBalance": 1 },
        });
        let s = summarize(&data);
        assert_eq!(s.expenses, 2);
        assert_eq!(s.other_records, 3);
        assert_eq!(s.first_date.as_deref(), Some("2024-01-02"));
        assert_eq!(s.last_date.as_deref(), Some("2025-03-04"));
    }
}
