use super::{csv_opener, store};
use crate::host::HostRef;
use crate::model::response::Response;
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

pub async fn dispatch(host: &HostRef, command: &str, a: &Value) -> Option<Response> {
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
