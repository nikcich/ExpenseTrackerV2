use crate::api::events::notify_store_changed;
use crate::model::response::{Response, Status};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use crate::host::HostRef;

#[derive(Serialize, Deserialize)]
pub struct ExportPayload {
    pub version: u32,
    pub data: Value,
}

pub const EXPORT_VERSION: u32 = 1;

pub fn store_set_json_value(host: &HostRef, key: String, value: Value) -> Response {
    match host.store().set_json_value(&key, value) {
        Ok(_) => {
            notify_store_changed(&**host, &key);
            Response::ok("Value saved".to_string(), Option::<String>::None)
        }
        Err(e) => Response::err(
            format!("Failed to save value: {}", e),
            Option::<String>::None,
        ),
    }
}

pub fn store_get_json_value(host: &HostRef, key: String) -> Response {
    match host.store().get_json_value(&key) {
        Ok(Some(val)) => Response::ok("Value retrieved".to_string(), Some(val)),
        Ok(None) => Response::new(
            Status::NotFound,
            "Key not found".to_string(),
            Option::<Value>::None,
        ),
        Err(e) => Response::err(format!("Failed to get value: {}", e), Option::<Value>::None),
    }
}

pub fn export_all_data(host: &HostRef) -> Response {
    let data = host.store().get_all_store_data();
    let payload = ExportPayload {
        version: EXPORT_VERSION,
        data,
    };
    Response::ok("Data exported".to_string(), Some(payload))
}

pub fn import_all_data(host: &HostRef, data: Value) -> Response {
    let imported: ExportPayload = match serde_json::from_value(data) {
        Ok(v) => v,
        Err(e) => {
            return Response::err(
                format!("Invalid import file: {}", e),
                Option::<Value>::None,
            )
        }
    };

    if imported.version > EXPORT_VERSION {
        return Response::err(
            format!(
                "Import file version {} is newer than supported version {}",
                imported.version, EXPORT_VERSION
            ),
            Option::<Value>::None,
        );
    }

    let backup_path = match crate::share::backup_before_import(host) {
        Ok(path) => path,
        Err(e) => {
            return Response::err(
                format!("Couldn't back up your current data, so nothing was imported: {}", e),
                Option::<Value>::None,
            )
        }
    };

    if let Some(obj) = imported.data.as_object() {
        let keys: Vec<String> = obj.keys().cloned().collect();
        for key in &keys {
            if let Some(value) = obj.get(key) {
                if let Err(e) = host.store().set_json_value(key, value.clone()) {
                    return Response::err(
                        format!("Failed to import key '{}': {}", key, e),
                        Option::<Value>::None,
                    );
                }
                notify_store_changed(&**host, key);
            }
        }
    }

    Response::ok(
        "Data imported successfully".to_string(),
        Some(serde_json::json!({
            "imported_keys": imported.data.as_object().map(|o| o.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
            "backup_path": backup_path,
        })),
    )
}
