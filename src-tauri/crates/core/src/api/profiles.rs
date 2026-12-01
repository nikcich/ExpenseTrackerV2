use crate::host::HostRef;
use crate::migration::{self, Target};
use crate::model::response::Response;
use serde_json::json;

fn announce(host: &HostRef) {
    host.emit_store_changed("*", "profiles");
}

pub fn list(host: &HostRef) -> Response {
    Response::ok(
        "Profiles".to_string(),
        json!({
            "profiles": host.registry().list(),
            "schemaVersion": host.registry().schema_version(),
        }),
    )
}

pub fn create(host: &HostRef, name: String) -> Response {
    match host.registry().create(&name) {
        Ok(profile) => {
            announce(host);
            Response::ok("Profile created".to_string(), profile)
        }
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

pub fn rename(host: &HostRef, id: String, name: String) -> Response {
    match host.registry().rename(&id, &name) {
        Ok(profile) => {
            announce(host);
            Response::ok("Profile renamed".to_string(), profile)
        }
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

pub fn delete(host: &HostRef, id: String) -> Response {
    let backup = crate::host::Scope::new(host, Some(&id))
        .and_then(|scope| crate::share::transfer::backup_current(&scope, crate::share::transfer::BackupReason::Replace));
    if let Err(e) = backup {
        return Response::err(format!("Couldn't back up the profile first, so nothing was deleted: {e}"), Option::<()>::None);
    }
    match host.registry().delete(&id) {
        Ok(()) => {
            announce(host);
            Response::ok("Profile deleted".to_string(), json!({ "backupPath": backup.ok() }))
        }
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

pub fn legacy_state(host: &HostRef) -> Response {
    Response::ok("Legacy data".to_string(), migration::legacy_state(host))
}

pub fn legacy_migrate(host: &HostRef, profile_id: Option<String>, new_profile_name: Option<String>) -> Response {
    let target = match (profile_id.filter(|s| !s.is_empty()), new_profile_name.filter(|s| !s.trim().is_empty())) {
        (_, Some(name)) => Target::New(name),
        (Some(id), None) => Target::Existing(id),
        (None, None) => return Response::err("Choose a profile to migrate into".to_string(), Option::<()>::None),
    };
    match migration::migrate(host, target) {
        Ok(result) => Response::ok("Migrated".to_string(), result),
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

pub fn legacy_remove(host: &HostRef) -> Response {
    match migration::remove_legacy(host) {
        Ok(path) => Response::ok("Old data removed".to_string(), json!({ "archivePath": path })),
        Err(e) => Response::err(e, Option::<()>::None),
    }
}
