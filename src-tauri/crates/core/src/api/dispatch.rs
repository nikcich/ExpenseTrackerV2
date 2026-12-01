use super::{csv_opener, profiles, store};
use crate::host::{HostRef, Scope};
use crate::model::response::{Response, Status};
use crate::share;
use serde::de::DeserializeOwned;
use serde_json::Value;

fn arg<T: DeserializeOwned>(args: &Value, name: &str) -> Result<T, Response> {
    let value = args.get(name).cloned().unwrap_or(Value::Null);
    serde_json::from_value(value)
        .map_err(|e| Response::err(format!("Bad or missing argument '{name}': {e}"), Option::<()>::None))
}

macro_rules! args {
    ($args:expr, $($name:literal),+ $(,)?) => {
        ($(match arg($args, $name) { Ok(v) => v, Err(r) => return Some(r) }),+)
    };
}

pub async fn dispatch(host: &HostRef, profile: Option<&str>, command: &str, a: &Value) -> Option<Response> {
    let global = match command {
        "profiles_list" => profiles::list(host),
        "profile_create" => {
            let name = args!(a, "name");
            profiles::create(host, name)
        }
        "profile_rename" => {
            let (id, name) = args!(a, "id", "name");
            profiles::rename(host, id, name)
        }
        "profile_delete" => {
            let id = args!(a, "id");
            profiles::delete(host, id)
        }
        "legacy_data_state" => profiles::legacy_state(host),
        "legacy_data_migrate" => {
            let (profile_id, new_name) = args!(a, "profileId", "newProfileName");
            profiles::legacy_migrate(host, profile_id, new_name)
        }
        "legacy_data_remove" => profiles::legacy_remove(host),
        _ => {
            let host = match Scope::new(host, profile) {
                Ok(scope) => scope,
                Err(e) => return Some(Response::new(Status::NotFound, e, Option::<()>::None)),
            };
            return dispatch_scoped(&host, command, a).await;
        }
    };
    Some(global)
}

async fn dispatch_scoped(host: &Scope, command: &str, a: &Value) -> Option<Response> {
    let response = match command {
        "store_get_json_value" => {
            let key = args!(a, "key");
            store::store_get_json_value(host, key)
        }
        "store_set_json_value" => {
            let (key, value) = args!(a, "key", "value");
            store::store_set_json_value(host, key, value)
        }
        "export_all_data" => store::export_all_data(host),
        "import_all_data" => {
            let data = args!(a, "data");
            store::import_all_data(host, data)
        }
        "open_csv_from_path" => {
            let (file, defs) = args!(a, "file", "customDefinitionsJson");
            csv_opener::open_csv_from_path(host, file, defs)
        }
        "parse_csv_from_path" => {
            let (path, key, defs) = args!(a, "path", "csvDefinitionKey", "customDefinitionsJson");
            csv_opener::parse_csv_from_path(host, path, key, defs)
        }
        "update_expense" => {
            let (hash, expense) = args!(a, "hash", "expense");
            csv_opener::update_expense(host, hash, expense)
        }
        "update_bulk_expenses" => {
            let (hashes, expenses) = args!(a, "hashes", "expenses");
            csv_opener::update_bulk_expenses(host, hashes, expenses)
        }
        "add_expense_manual" => {
            let expense = args!(a, "expense");
            csv_opener::add_expense_manual(host, expense)
        }
        "remove_expense" => {
            let hash = args!(a, "hash");
            csv_opener::remove_expense(host, hash)
        }
        "remove_bulk_expenses" => {
            let hashes = args!(a, "hashes");
            csv_opener::remove_bulk_expenses(host, hashes)
        }
        "restore_expenses" => {
            let expenses = args!(a, "expenses");
            csv_opener::restore_expenses(host, expenses)
        }
        "save_csv_to_path" => {
            let (path, content) = args!(a, "path", "content");
            csv_opener::save_csv_to_path(host, path, content)
        }
        "save_binary_to_path" => {
            let (path, bytes) = args!(a, "path", "bytes");
            csv_opener::save_binary_to_path(host, path, bytes)
        }
        "read_text_file" => {
            let path = args!(a, "path");
            csv_opener::read_text_file(host, path)
        }
        "read_csv_preview" => {
            let (path, rows) = args!(a, "path", "rows");
            csv_opener::read_csv_preview(host, path, rows)
        }
        "preview_csv_parse" => {
            let (path, definition) = args!(a, "path", "definitionJson");
            csv_opener::preview_csv_parse(host, path, definition)
        }
        "share_start_receiving" => share::share_start_receiving(host).await,
        "share_stop_receiving" => share::share_stop_receiving(host),
        "share_start_discovery" => share::share_start_discovery(host),
        "share_stop_discovery" => share::share_stop_discovery(host),
        "share_send_data" => {
            let (peer, code) = args!(a, "peer", "code");
            share::share_send_data(host, peer, code).await
        }
        "share_test_connection" => {
            let (peer, code) = args!(a, "peer", "code");
            share::share_test_connection(peer, code).await
        }
        "share_respond_offer" => {
            let (offer_id, decision) = args!(a, "offerId", "decision");
            share::share_respond_offer(host, offer_id, decision)
        }
        "share_restore_backup" => {
            let path = args!(a, "path");
            share::share_restore_backup(host, path)
        }
        "share_list_backups" => share::share_list_backups(host),
        _ => return None,
    };
    Some(response)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::testing::TestHost;
    use serde_json::json;

    async fn call(host: &HostRef, profile: Option<&str>, command: &str, args: Value) -> Value {
        let response = dispatch(host, profile, command, &args).await.expect("known command");
        serde_json::to_value(response).unwrap()
    }

    fn host() -> HostRef {
        TestHost::new()
    }

    #[tokio::test]
    async fn the_same_key_holds_different_values_per_profile() {
        let host = host();
        let mom = call(&host, None, "profile_create", json!({"name": "Mom"})).await["message"]["id"]
            .as_str()
            .unwrap()
            .to_string();

        call(&host, None, "store_set_json_value", json!({"key": "budgets", "value": ["dad"]})).await;
        call(&host, Some(&mom), "store_set_json_value", json!({"key": "budgets", "value": ["mom"]})).await;

        let dad = call(&host, Some("default"), "store_get_json_value", json!({"key": "budgets"})).await;
        let mom_value = call(&host, Some(&mom), "store_get_json_value", json!({"key": "budgets"})).await;
        assert_eq!(dad["message"], json!(["dad"]));
        assert_eq!(mom_value["message"], json!(["mom"]));
    }

    #[tokio::test]
    async fn a_missing_profile_means_the_first_one_and_an_unknown_one_is_refused() {
        let host = host();
        call(&host, Some("default"), "store_set_json_value", json!({"key": "k", "value": 1})).await;
        assert_eq!(call(&host, None, "store_get_json_value", json!({"key": "k"})).await["message"], json!(1));
        assert_eq!(call(&host, Some(""), "store_get_json_value", json!({"key": "k"})).await["message"], json!(1));

        let refused = call(&host, Some("ghost"), "store_set_json_value", json!({"key": "k", "value": 2})).await;
        assert_eq!(refused["status"], 404);
        assert_eq!(call(&host, None, "store_get_json_value", json!({"key": "k"})).await["message"], json!(1));
    }

    #[tokio::test]
    async fn expenses_added_in_one_profile_never_show_in_another() {
        let host = host();
        let kid = call(&host, None, "profile_create", json!({"name": "Kid"})).await["message"]["id"]
            .as_str()
            .unwrap()
            .to_string();
        let expense = json!({"id": "", "description": "Lunch", "amount": 5.5, "tags": [], "date": "2026-03-01T00:00:00"});
        assert_eq!(call(&host, Some(&kid), "add_expense_manual", json!({"expense": expense})).await["status"], 201);

        let kid_export = call(&host, Some(&kid), "export_all_data", json!({})).await;
        let dad_export = call(&host, Some("default"), "export_all_data", json!({})).await;
        assert_eq!(kid_export["message"]["data"]["expenses"].as_object().unwrap().len(), 1);
        assert!(dad_export["message"]["data"].is_null());
    }

    #[tokio::test]
    async fn deleting_a_profile_backs_it_up_first_and_removes_its_data() {
        let host = host();
        let kid = call(&host, None, "profile_create", json!({"name": "Kid"})).await["message"]["id"]
            .as_str()
            .unwrap()
            .to_string();
        call(&host, Some(&kid), "store_set_json_value", json!({"key": "budgets", "value": [1]})).await;

        let deleted = call(&host, None, "profile_delete", json!({"id": kid})).await;
        assert_eq!(deleted["status"], 200);
        let backup = deleted["message"]["backupPath"].as_str().unwrap();
        assert!(std::path::Path::new(backup).exists());
        assert_eq!(call(&host, None, "profiles_list", json!({})).await["message"]["profiles"].as_array().unwrap().len(), 1);
        assert_eq!(call(&host, Some(&kid), "store_get_json_value", json!({"key": "budgets"})).await["status"], 404);
        assert_eq!(call(&host, None, "profile_delete", json!({"id": "default"})).await["status"], 500);
    }

    #[tokio::test]
    async fn backup_lists_are_per_profile() {
        let host = host();
        let kid = call(&host, None, "profile_create", json!({"name": "Kid"})).await["message"]["id"]
            .as_str()
            .unwrap()
            .to_string();
        call(&host, Some(&kid), "import_all_data", json!({"data": {"version": 1, "data": {"budgets": [1]}}})).await;

        let kid_backups = call(&host, Some(&kid), "share_list_backups", json!({})).await;
        let dad_backups = call(&host, Some("default"), "share_list_backups", json!({})).await;
        assert_eq!(kid_backups["message"].as_array().unwrap().len(), 1);
        assert_eq!(dad_backups["message"].as_array().unwrap().len(), 0);

        let path = kid_backups["message"][0]["path"].as_str().unwrap().to_string();
        let wrong_profile = call(&host, Some("default"), "share_restore_backup", json!({"path": path})).await;
        assert_eq!(wrong_profile["status"], 500);
    }

    #[tokio::test]
    async fn bad_arguments_and_unknown_commands() {
        let host = host();
        assert_eq!(call(&host, None, "profile_create", json!({})).await["status"], 500);
        assert!(dispatch(&host, None, "nope", &json!({})).await.is_none());
    }
}
