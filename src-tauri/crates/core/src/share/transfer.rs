use super::merge;
use super::protocol::TransferSummary;
use crate::api::store::{ExportPayload, EXPORT_VERSION};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use crate::host::Scope;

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
    Save,
}

pub struct Outgoing {
    pub bytes: Vec<u8>,
    pub summary: TransferSummary,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug)]
#[serde(rename_all = "camelCase")]
pub enum BackupReason {
    Merge,
    Replace,
    Restore,
    Import,
    Migration,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupMeta {
    reason: BackupReason,
    from_name: Option<String>,
    created_at: String,
}

#[derive(Serialize, Deserialize)]
struct BackupFile {
    version: u32,
    data: Value,
    #[serde(default)]
    meta: Option<BackupMeta>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    path: String,
    created_at: Option<String>,
    reason: Option<BackupReason>,
    from_name: Option<String>,
    expenses: usize,
}

pub struct Applied {
    pub message: String,
    pub backup_path: String,
}

pub struct SavedFile {
    pub message: String,
    pub path: String,
}

pub fn build_outgoing(app: &Scope) -> Result<Outgoing, String> {
    let data = merge::strip_local(&app.store().get_all_store_data());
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

pub(crate) fn summarize(data: &Value) -> TransferSummary {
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

pub fn apply(
    app: &Scope,
    incoming: &Value,
    decision: ReceiveDecision,
    from_name: &str,
) -> Result<Applied, String> {
    let current = app.store().get_all_store_data();
    let reason = match decision {
        ReceiveDecision::Replace => BackupReason::Replace,
        _ => BackupReason::Merge,
    };
    let backup_path = write_backup(app, &current, reason, Some(from_name))?;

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
        ReceiveDecision::Decline | ReceiveDecision::Save => return Err("Nothing to apply".to_string()),
    };

    commit(app, &current, &next)?;
    Ok(Applied {
        message,
        backup_path: backup_path.to_string_lossy().into_owned(),
    })
}

fn sanitize_file_part(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '\'' | '.'))
        .collect();
    let trimmed = cleaned.trim().trim_matches('.').to_string();
    if trimmed.is_empty() {
        "another device".to_string()
    } else {
        trimmed
    }
}

fn unique_path(dir: &Path, stem: &str) -> PathBuf {
    let first = dir.join(format!("{stem}.json"));
    if !first.exists() {
        return first;
    }
    (2..)
        .map(|n| dir.join(format!("{stem} ({n}).json")))
        .find(|p| !p.exists())
        .expect("an unused file name exists")
}

pub fn save_to_file(app: &Scope, payload: &ExportPayload, from_name: &str) -> Result<SavedFile, String> {
    let dir = match app.download_dir() {
        Some(dir) => dir,
        None => app
            .app_data_dir()
            .map_err(|e| format!("Couldn't find a folder to save to: {e}"))?,
    };
    std::fs::create_dir_all(&dir).map_err(|e| format!("Couldn't open {}: {e}", dir.display()))?;

    let stem = format!(
        "Expense Tracker from {} {}",
        sanitize_file_part(from_name),
        chrono::Local::now().format("%Y-%m-%d")
    );
    let path = unique_path(&dir, &stem);
    let bytes = serde_json::to_vec_pretty(payload).map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| format!("Couldn't save the file: {e}"))?;

    let expenses = payload
        .data
        .get("expenses")
        .and_then(Value::as_object)
        .map_or(0, |e| e.len());
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    Ok(SavedFile {
        message: format!(
            "Saved {} {} as {}",
            expenses,
            if expenses == 1 { "transaction" } else { "transactions" },
            file_name
        ),
        path: path.to_string_lossy().into_owned(),
    })
}

pub fn restore_backup(app: &Scope, path: &str) -> Result<(), String> {
    let requested = Path::new(path)
        .canonicalize()
        .map_err(|_| "That backup no longer exists".to_string())?;
    let allowed = readable_backup_dirs(app)?
        .into_iter()
        .filter_map(|d| d.canonicalize().ok())
        .any(|d| requested.parent() == Some(d.as_path()));
    if !allowed {
        return Err("Not a backup of this profile".to_string());
    }

    let bytes = std::fs::read(&requested).map_err(|e| e.to_string())?;
    let payload = parse_incoming(&bytes)?;
    let current = app.store().get_all_store_data();
    write_backup(app, &current, BackupReason::Restore, None)?;
    let next = merge::replace(&current, &payload.data);
    commit(app, &current, &next)
}

pub fn backup_current(app: &Scope, reason: BackupReason) -> Result<String, String> {
    let current = app.store().get_all_store_data();
    write_backup(app, &current, reason, None).map(|p| p.to_string_lossy().into_owned())
}

pub fn list_backups(app: &Scope) -> Result<Vec<BackupEntry>, String> {
    let mut files: Vec<PathBuf> = readable_backup_dirs(app)?
        .iter()
        .flat_map(|dir| backup_files(dir))
        .collect();
    files.sort_by_key(|p| p.file_name().map(|n| n.to_os_string()));
    files.reverse();
    Ok(files
        .into_iter()
        .filter_map(|path| {
            let file: BackupFile = serde_json::from_slice(&std::fs::read(&path).ok()?).ok()?;
            let expenses = file
                .data
                .get("expenses")
                .and_then(Value::as_object)
                .map_or(0, |e| e.len());
            let meta = file.meta;
            Some(BackupEntry {
                path: path.to_string_lossy().into_owned(),
                created_at: meta.as_ref().map(|m| m.created_at.clone()),
                reason: meta.as_ref().map(|m| m.reason),
                from_name: meta.and_then(|m| m.from_name),
                expenses,
            })
        })
        .collect())
}

fn commit(app: &Scope, current: &Value, next: &Value) -> Result<(), String> {
    app.store()
        .replace_all_store_data(next)
        .map_err(|e| format!("Could not save data: {e}"))?;

    let keys: BTreeSet<&String> = [current, next]
        .iter()
        .filter_map(|v| v.as_object())
        .flat_map(|o| o.keys())
        .collect();
    for key in keys {
        app.notify(key);
    }
    Ok(())
}

fn backup_root(app: &Scope) -> Result<PathBuf, String> {
    let dir = app.app_data_dir()?.join(BACKUP_DIR);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create backup folder: {e}"))?;
    Ok(dir)
}

fn backup_dir(app: &Scope) -> Result<PathBuf, String> {
    let dir = backup_root(app)?.join(app.profile());
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create backup folder: {e}"))?;
    Ok(dir)
}

fn readable_backup_dirs(app: &Scope) -> Result<Vec<PathBuf>, String> {
    let mut dirs = vec![backup_dir(app)?];
    if app.is_default_profile() {
        dirs.push(backup_root(app)?);
    }
    Ok(dirs)
}

fn write_backup(
    app: &Scope,
    current: &Value,
    reason: BackupReason,
    from_name: Option<&str>,
) -> Result<PathBuf, String> {
    let dir = backup_dir(app)?;
    let now = chrono::Local::now();
    let path = dir.join(format!("before-share-{}.json", now.format("%Y%m%d-%H%M%S-%3f")));
    let bytes = serde_json::to_vec(&BackupFile {
        version: EXPORT_VERSION,
        data: current.clone(),
        meta: Some(BackupMeta {
            reason,
            from_name: from_name.map(str::to_string),
            created_at: now.to_rfc3339(),
        }),
    })
    .map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| format!("Could not write backup: {e}"))?;
    prune_backups(&dir);
    Ok(path)
}

fn backup_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("before-share-") && n.ends_with(".json"))
        })
        .collect();
    files.sort();
    files
}

fn prune_backups(dir: &Path) {
    let files = backup_files(dir);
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
    fn sanitize_file_part_strips_path_characters() {
        assert_eq!(sanitize_file_part("../../etc/passwd"), "etcpasswd");
        assert_eq!(sanitize_file_part("Nik's MacBook"), "Nik's MacBook");
        assert_eq!(sanitize_file_part("///"), "another device");
    }

    #[test]
    fn unique_path_never_overwrites_an_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let first = unique_path(dir.path(), "Backup");
        assert_eq!(first.file_name().unwrap(), "Backup.json");
        std::fs::write(&first, "x").unwrap();
        let second = unique_path(dir.path(), "Backup");
        assert_eq!(second.file_name().unwrap(), "Backup (2).json");
        std::fs::write(&second, "x").unwrap();
        assert_eq!(unique_path(dir.path(), "Backup").file_name().unwrap(), "Backup (3).json");
    }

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
