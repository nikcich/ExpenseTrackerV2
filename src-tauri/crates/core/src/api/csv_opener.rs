use std::fs;

use crate::api::events::notify_store_changed;
use crate::definition::csv_definition::{
    CsvDefinition, CsvDefinitionKey, CsvParser, CSV_DEFINITIONS,
};
use crate::definition::dynamic_csv_definition::DynamicCsvDefinition;
use crate::model::expense::Expense;
use crate::model::response::{Response, Status};
use crate::service::csv_file_service::{open_csv_file_and_find_definitions, open_file_from_path};
use chrono::Utc;
use serde::Serialize;
use serde_json::{json, Value};
use std::error::Error as StdError;
use crate::host::HostRef;

/// Opens a CSV file from a given path.
///
/// If a valid definition was found, the response JSON body will contain the definition key.
/// Multiple definitions may be found for a given CSV file.
/// If no valid definition was found, the response will contain an error message in header.
/// If an error occurred, the response will contain an error message in header.
/// Returns:
/// Response message containing Status code, Header message (String), and JSON Body
pub fn open_csv_from_path(host: &HostRef, file: String, custom_definitions_json: Option<String>) -> Response {
    let file = match host.resolve_user_path(&file) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<Vec<String>>::None),
    };
    match open_file_from_path(&file) {
        Ok(file) => {
            println!("File opened: {:?}", file);

            let find_matched_definitions: Result<Option<Vec<CsvDefinitionKey>>, Box<dyn StdError>> =
                open_csv_file_and_find_definitions(&file, &CSV_DEFINITIONS);

            let mut all_keys: Vec<String> = Vec::new();

            if find_matched_definitions.is_ok() {
                if let Some(list_of_keys) = find_matched_definitions.unwrap() {
                    for key in list_of_keys {
                        all_keys.push(format!("{:?}", key));
                    }
                }
            }

            if let Some(json) = custom_definitions_json {
                let all_custom: Vec<DynamicCsvDefinition> =
                    serde_json::from_str(&json).unwrap_or_default();
                for d in &all_custom {
                    if !all_keys.contains(&d.id) {
                        all_keys.push(d.id.clone());
                    }
                }
            }

            if all_keys.is_empty() {
                Response::new(
                    Status::NotFound,
                    String::from("No matching definition found"),
                    Option::<Vec<String>>::None,
                )
            } else {
                Response::new(
                    Status::Found,
                    String::from("Matching definition found"),
                    &all_keys,
                )
            }
        }
        Err(e) => Response::err(
            format!("Failed to open file: {}", e),
            Option::<Vec<String>>::None,
        ),
    }
}

pub fn parse_csv_from_path(
    host: &HostRef,
    path: String,
    csv_definition_key: String,
    custom_definitions_json: Option<String>,
) -> Response {
    let path = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<String>::None),
    };
    let csv_definition = if let Some(builtin_key) = match csv_definition_key.as_str() {
        "WellsFargo" => Some(CsvDefinitionKey::WellsFargo),
        "WellsFargo2026" => Some(CsvDefinitionKey::WellsFargo2026),
        "CapitalOne" => Some(CsvDefinitionKey::CapitalOne),
        "Amex" => Some(CsvDefinitionKey::Amex),
        "ExpenseTrackerV1" => Some(CsvDefinitionKey::ExpenseTrackerV1),
        "CapitalOneSavorOne" => Some(CsvDefinitionKey::CapitalOneSavorOne),
        "BankLeumi" => Some(CsvDefinitionKey::BankLeumi),
        "Max" => Some(CsvDefinitionKey::Max),
        "NavyFederal" => Some(CsvDefinitionKey::NavyFederal),
        "ExpenseTrackerBackup" => Some(CsvDefinitionKey::ExpenseTrackerBackup),
        "ExpenseTrackerV2" => Some(CsvDefinitionKey::ExpenseTrackerV2),
        _ => None,
    } {
        match CSV_DEFINITIONS.get(&builtin_key) {
            Some(def) => def.clone(),
            None => {
                return Response::err(
                    format!("Built-in definition not found: {}", csv_definition_key),
                    Option::<String>::None,
                );
            }
        }
    } else if let Some(json) = custom_definitions_json {
        let all_custom: Vec<DynamicCsvDefinition> = serde_json::from_str(&json).unwrap_or_default();
        match all_custom.iter().find(|d| d.id == csv_definition_key) {
            Some(dyn_def) => CsvDefinition::from(dyn_def),
            None => {
                return Response::err(
                    format!("Custom definition not found: {}", csv_definition_key),
                    Option::<String>::None,
                );
            }
        }
    } else {
        return Response::err(
            format!("Unknown definition: {}", csv_definition_key),
            Option::<String>::None,
        );
    };

    match crate::service::csv_file_service::parse_csv_file_with_definition(
        host.store(),
        path,
        &csv_definition,
    ) {
        Ok((added_count, duplicate_count, _min_date, _max_date)) => {
            notify_store_changed(&**host, "expenses");

            let today = Utc::now().format("%Y-%m-%d").to_string();

            let mut history: Vec<Value> = host.store()
                .get_json_value("import_history")
                .ok()
                .flatten()
                .and_then(|v| v.as_array().cloned())
                .unwrap_or_default();

            history.push(json!(today));

            let _ = host.store().set_json_value("import_history", Value::Array(history));

            return Response::new(
                Status::Created,
                String::from("CSV parsed successfully"),
                json!({
                    "message": format!(
                        "Added {} entries, ignored {} duplicate entries",
                        &added_count, &duplicate_count
                    ),
                    "importDate": today,
                }),
            );
        }
        Err(e) => {
            return Response::err(
                format!("Failed to parse CSV: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn add_expense_manual(
    host: &HostRef,
    expense: Expense,
) -> Response {
    match host.store().add_expense(expense, true) {
        Ok(added) => {
            if added {
                notify_store_changed(&**host, "expenses");
                return Response::new(
                    Status::Created,
                    String::from("Expense added successfully"),
                    Option::<String>::None,
                );
            } else {
                return Response::new(
                    Status::Conflict,
                    String::from("Expense already exists for same time"),
                    Option::<String>::None,
                );
            }
        }
        Err(e) => {
            return Response::err(
                format!("Failed to add expense: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn restore_expenses(
    host: &HostRef,
    expenses: Vec<Expense>,
) -> Response {
    match host.store().restore_expenses(expenses) {
        Ok(restored) => {
            if restored > 0 {
                notify_store_changed(&**host, "expenses");
            }
            Response::ok(format!("Restored {restored} expenses"), Some(restored))
        }
        Err(e) => Response::err(format!("Failed to restore expenses: {e}"), Option::<usize>::None),
    }
}

pub fn remove_bulk_expenses(
    host: &HostRef,
    hashes: Vec<String>,
) -> Response {
    match host.store().remove_bulk_expenses(hashes) {
        Ok(updated) => {
            if updated {
                notify_store_changed(&**host, "expenses");
                return Response::ok(
                    String::from("Expenses removed successfully"),
                    Option::<String>::None,
                );
            } else {
                return Response::new(
                    Status::NotFound,
                    String::from("One or more expenses not found"),
                    Option::<String>::None,
                );
            }
        }
        Err(e) => {
            return Response::err(
                format!("Failed to remove expenses: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn remove_expense(
    host: &HostRef,
    hash: String,
) -> Response {
    match host.store().remove_expense(&hash) {
        Ok(updated) => {
            if updated {
                notify_store_changed(&**host, "expenses");
                return Response::ok(
                    String::from("Expense removed successfully"),
                    Option::<String>::None,
                );
            } else {
                return Response::new(
                    Status::NotFound,
                    String::from("Expense not found"),
                    Option::<String>::None,
                );
            }
        }
        Err(e) => {
            return Response::err(
                format!("Failed to remove expense: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn update_bulk_expenses(
    host: &HostRef,
    hashes: Vec<String>,
    expenses: Vec<Expense>,
) -> Response {
    match host.store().update_bulk_expenses(hashes, expenses) {
        Ok(updated) => {
            if updated {
                notify_store_changed(&**host, "expenses");
                return Response::ok(
                    String::from("Expenses updated successfully"),
                    Option::<String>::None,
                );
            } else {
                return Response::new(
                    Status::NotFound,
                    String::from("One or more expenses not found"),
                    Option::<String>::None,
                );
            }
        }
        Err(e) => {
            return Response::err(
                format!("Failed to update expenses: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn update_expense(
    host: &HostRef,
    hash: String,
    expense: Expense,
) -> Response {
    match host.store().update_expense(hash, expense) {
        Ok(updated) => {
            if updated {
                notify_store_changed(&**host, "expenses");
                return Response::ok(
                    String::from("Expense updated successfully"),
                    Option::<String>::None,
                );
            } else {
                return Response::new(
                    Status::NotFound,
                    String::from("Expense not found"),
                    Option::<String>::None,
                );
            }
        }
        Err(e) => {
            return Response::err(
                format!("Failed to update expense: {}", e),
                Option::<String>::None,
            );
        }
    }
}

pub fn save_csv_to_path(host: &HostRef, path: String, content: String) -> Response {
    let target = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<String>::None),
    };
    match fs::write(&target, content) {
        Ok(_) => Response::ok(String::from("File saved successfully"), Some(path)),
        Err(e) => Response::err(
            format!("Failed to save file: {}", e),
            Option::<String>::None,
        ),
    }
}

pub fn save_binary_to_path(host: &HostRef, path: String, bytes: Vec<u8>) -> Response {
    let target = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<String>::None),
    };
    match fs::write(&target, bytes) {
        Ok(_) => Response::ok(String::from("File saved successfully"), Some(path)),
        Err(e) => Response::err(
            format!("Failed to save file: {}", e),
            Option::<String>::None,
        ),
    }
}

pub fn read_text_file(host: &HostRef, path: String) -> Response {
    let path = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<String>::None),
    };
    match fs::read_to_string(&path) {
        Ok(content) => Response::ok(String::from("File read successfully"), Some(content)),
        Err(e) => Response::err(
            format!("Failed to read file: {}", e),
            Option::<String>::None,
        ),
    }
}

pub fn read_csv_preview(host: &HostRef, path: String, rows: usize) -> Response {
    let path = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<Vec<Vec<String>>>::None),
    };
    let file = match open_file_from_path(&path) {
        Ok(f) => f,
        Err(e) => {
            return Response::err(
                format!("Failed to open file: {}", e),
                Option::<Vec<Vec<String>>>::None,
            );
        }
    };

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .from_reader(file);

    let mut result: Vec<Vec<String>> = Vec::new();
    for (i, record) in reader.records().enumerate() {
        if i >= rows {
            break;
        }
        match record {
            Ok(rec) => {
                result.push(rec.iter().map(|s| s.to_string()).collect());
            }
            Err(_) => break,
        }
    }

    Response::ok(String::from("Preview loaded"), Some(result))
}

#[derive(Serialize, Clone, Debug)]
pub struct PreviewResult {
    pub row: usize,
    pub expense: Option<Expense>,
    pub error: Option<String>,
}

pub fn preview_csv_parse(host: &HostRef, path: String, definition_json: String) -> Response {
    let path = match host.resolve_user_path(&path) {
        Ok(p) => p,
        Err(e) => return Response::err(e, Option::<Vec<PreviewResult>>::None),
    };
    let dyn_def: DynamicCsvDefinition = match serde_json::from_str(&definition_json) {
        Ok(d) => d,
        Err(e) => {
            return Response::err(
                format!("Invalid definition JSON: {}", e),
                Option::<Vec<PreviewResult>>::None,
            );
        }
    };

    let csv_def = CsvDefinition::from(&dyn_def);

    let file = match open_file_from_path(&path) {
        Ok(f) => f,
        Err(e) => {
            return Response::err(
                format!("Failed to open file: {}", e),
                Option::<Vec<PreviewResult>>::None,
            );
        }
    };

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(dyn_def.has_headers)
        .from_reader(file);

    let max_rows = 10;
    let mut results: Vec<PreviewResult> = Vec::new();

    for (i, record) in reader.records().enumerate() {
        if i >= max_rows {
            break;
        }
        match record {
            Ok(rec) => match csv_def.parse_record(&rec) {
                Ok(expense) => results.push(PreviewResult {
                    row: i,
                    expense: Some(expense),
                    error: None,
                }),
                Err(e) => results.push(PreviewResult {
                    row: i,
                    expense: None,
                    error: Some(format!("{}", e)),
                }),
            },
            Err(e) => results.push(PreviewResult {
                row: i,
                expense: None,
                error: Some(format!("Failed to read row: {}", e)),
            }),
        }
    }

    Response::ok(format!("Parsed {} rows", results.len()), Some(results))
}
