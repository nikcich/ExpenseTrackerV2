use serde_json::{Map, Value};
use std::collections::HashSet;

pub const LOCAL_ONLY_KEYS: [&str; 2] = ["settings", "charts_layout"];

const EXPENSES_KEY: &str = "expenses";
const MAP_KEYS: [&str; 9] = [
    "stocks",
    "grants",
    "rsu_vests",
    "rsu_settlements",
    "sales",
    "balance_snapshots",
    "ssdi_pay_periods",
    "budgets",
    "categorize_rules",
];
const ID_ARRAY_KEYS: [&str; 1] = ["custom_csv_definitions"];
const STRING_SET_KEYS: [&str; 1] = ["import_history"];

#[derive(Debug, Default, PartialEq)]
pub struct MergeSummary {
    pub added: usize,
    pub skipped: usize,
    pub filled: usize,
    pub other_added: usize,
}

impl MergeSummary {
    pub fn describe(&self) -> String {
        let mut parts = vec![
            format!("Added {} {}", self.added, plural(self.added, "expense", "expenses")),
            format!("skipped {} already here", self.skipped),
        ];
        if self.filled > 0 {
            parts.push(format!("filled in tags/groups on {}", self.filled));
        }
        if self.other_added > 0 {
            parts.push(format!(
                "added {} other {}",
                self.other_added,
                plural(self.other_added, "record", "records")
            ));
        }
        parts.join(", ")
    }
}

pub fn describe_replace(data: &Value) -> String {
    let count = data
        .get(EXPENSES_KEY)
        .and_then(Value::as_object)
        .map_or(0, Map::len);
    format!(
        "Replaced all data — now {} {}",
        count,
        plural(count, "expense", "expenses")
    )
}

fn plural<'a>(n: usize, one: &'a str, many: &'a str) -> &'a str {
    if n == 1 {
        one
    } else {
        many
    }
}

fn as_object(value: &Value) -> Map<String, Value> {
    value.as_object().cloned().unwrap_or_default()
}

/// Checks that nothing in `source` got lost in `merged`. Used before committing a migration.
pub fn verify_superset(source: &Value, merged: &Value) -> Result<(), String> {
    let source = as_object(&strip_local(source));
    let merged = as_object(merged);
    for (key, theirs) in &source {
        let Some(mine) = merged.get(key) else {
            return Err(format!("\"{key}\" is missing after the migration"));
        };
        let missing = if key == EXPENSES_KEY || MAP_KEYS.contains(&key.as_str()) {
            let have = mine.as_object();
            theirs
                .as_object()
                .map_or(0, |t| t.keys().filter(|id| !have.is_some_and(|h| h.contains_key(*id))).count())
        } else if ID_ARRAY_KEYS.contains(&key.as_str()) {
            let have: HashSet<&str> = mine
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.get("id").and_then(Value::as_str)).collect())
                .unwrap_or_default();
            theirs.as_array().map_or(0, |t| {
                t.iter()
                    .filter_map(|v| v.get("id").and_then(Value::as_str))
                    .filter(|id| !have.contains(id))
                    .count()
            })
        } else if STRING_SET_KEYS.contains(&key.as_str()) {
            let have: HashSet<&str> = mine
                .as_array()
                .map(|a| a.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            theirs
                .as_array()
                .map_or(0, |t| t.iter().filter_map(Value::as_str).filter(|v| !have.contains(v)).count())
        } else {
            0
        };
        if missing > 0 {
            return Err(format!("{missing} item(s) in \"{key}\" did not make it across"));
        }
    }
    Ok(())
}

pub fn strip_local(data: &Value) -> Value {
    let mut obj = as_object(data);
    for key in LOCAL_ONLY_KEYS {
        obj.remove(key);
    }
    Value::Object(obj)
}

pub fn replace(current: &Value, incoming: &Value) -> Value {
    let current = as_object(current);
    let mut next = as_object(&strip_local(incoming));
    for key in LOCAL_ONLY_KEYS {
        if let Some(value) = current.get(key) {
            next.insert(key.to_string(), value.clone());
        }
    }
    Value::Object(next)
}

pub fn merge(current: &Value, incoming: &Value) -> (Value, MergeSummary) {
    let mut next = as_object(current);
    let incoming = as_object(&strip_local(incoming));
    let mut summary = MergeSummary::default();

    for (key, theirs) in incoming {
        let mine = next.remove(&key);
        let merged = match mine {
            None => {
                if key == EXPENSES_KEY {
                    summary.added += theirs.as_object().map_or(0, Map::len);
                } else {
                    summary.other_added += count_records(&key, &theirs);
                }
                theirs
            }
            Some(mine) if key == EXPENSES_KEY => merge_expenses(mine, &theirs, &mut summary),
            Some(mine) if MAP_KEYS.contains(&key.as_str()) => {
                merge_map(mine, &theirs, &mut summary.other_added)
            }
            Some(mine) if ID_ARRAY_KEYS.contains(&key.as_str()) => {
                merge_id_array(mine, &theirs, &mut summary.other_added)
            }
            Some(mine) if STRING_SET_KEYS.contains(&key.as_str()) => merge_string_set(mine, &theirs),
            Some(mine) => mine,
        };
        next.insert(key, merged);
    }

    (Value::Object(next), summary)
}

fn count_records(key: &str, value: &Value) -> usize {
    if key == EXPENSES_KEY || STRING_SET_KEYS.contains(&key) {
        return 0;
    }
    match value {
        Value::Object(o) if MAP_KEYS.contains(&key) => o.len(),
        Value::Array(a) if ID_ARRAY_KEYS.contains(&key) => a.len(),
        _ => 0,
    }
}

fn merge_expenses(mine: Value, theirs: &Value, summary: &mut MergeSummary) -> Value {
    let mut mine = match mine {
        Value::Object(o) => o,
        _ => {
            summary.added += theirs.as_object().map_or(0, Map::len);
            return theirs.clone();
        }
    };
    let Some(theirs) = theirs.as_object() else {
        return Value::Object(mine);
    };

    for (id, their_expense) in theirs {
        match mine.get_mut(id) {
            None => {
                mine.insert(id.clone(), their_expense.clone());
                summary.added += 1;
            }
            Some(my_expense) => {
                summary.skipped += 1;
                if fill_empty_fields(my_expense, their_expense) {
                    summary.filled += 1;
                }
            }
        }
    }
    Value::Object(mine)
}

fn fill_empty_fields(mine: &mut Value, theirs: &Value) -> bool {
    let (Some(mine), Some(theirs)) = (mine.as_object_mut(), theirs.as_object()) else {
        return false;
    };
    let mut changed = false;

    let my_tags_empty = mine
        .get("tags")
        .and_then(Value::as_array)
        .is_none_or(Vec::is_empty);
    if let Some(their_tags) = theirs.get("tags").filter(|t| t.as_array().is_some_and(|a| !a.is_empty())) {
        if my_tags_empty {
            mine.insert("tags".to_string(), their_tags.clone());
            changed = true;
        }
    }

    let my_group_empty = mine
        .get("group")
        .and_then(Value::as_str)
        .is_none_or(|g| g.trim().is_empty());
    if let Some(their_group) = theirs.get("group").filter(|g| g.as_str().is_some_and(|s| !s.trim().is_empty())) {
        if my_group_empty {
            mine.insert("group".to_string(), their_group.clone());
            changed = true;
        }
    }

    changed
}

fn merge_map(mine: Value, theirs: &Value, added: &mut usize) -> Value {
    let (Value::Object(mut mine), Some(theirs)) = (mine.clone(), theirs.as_object()) else {
        return mine;
    };
    for (id, record) in theirs {
        if !mine.contains_key(id) {
            mine.insert(id.clone(), record.clone());
            *added += 1;
        }
    }
    Value::Object(mine)
}

fn merge_id_array(mine: Value, theirs: &Value, added: &mut usize) -> Value {
    let (Value::Array(mut mine), Some(theirs)) = (mine.clone(), theirs.as_array()) else {
        return mine;
    };
    let ids: HashSet<String> = mine
        .iter()
        .filter_map(|r| r.get("id").and_then(Value::as_str).map(str::to_string))
        .collect();
    for record in theirs {
        let is_new = record
            .get("id")
            .and_then(Value::as_str)
            .is_some_and(|id| !ids.contains(id));
        if is_new {
            mine.push(record.clone());
            *added += 1;
        }
    }
    Value::Array(mine)
}

fn merge_string_set(mine: Value, theirs: &Value) -> Value {
    let (Value::Array(mut mine), Some(theirs)) = (mine.clone(), theirs.as_array()) else {
        return mine;
    };
    let mut seen: HashSet<Value> = mine.iter().cloned().collect();
    for item in theirs {
        if seen.insert(item.clone()) {
            mine.push(item.clone());
        }
    }
    Value::Array(mine)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn expense(id: &str, tags: &[&str], group: Option<&str>) -> Value {
        let mut e = json!({ "id": id, "description": "d", "amount": 1.0, "tags": tags, "date": "2026-01-01T00:00:00" });
        if let Some(g) = group {
            e["group"] = json!(g);
        }
        e
    }

    #[test]
    fn merging_into_an_empty_profile_counts_every_expense_as_added() {
        let incoming = json!({ "expenses": { "a": expense("a", &[], None), "b": expense("b", &[], None) } });
        let (merged, summary) = merge(&Value::Null, &incoming);
        assert_eq!(summary.added, 2);
        assert_eq!(summary.skipped, 0);
        assert_eq!(merged["expenses"].as_object().unwrap().len(), 2);
        assert!(summary.describe().starts_with("Added 2 expenses"));
    }

    #[test]
    fn merge_adds_new_expenses_and_skips_existing_ids() {
        let current = json!({ "expenses": { "a": expense("a", &["Food"], None) } });
        let incoming = json!({ "expenses": {
            "a": expense("a", &["Gas"], None),
            "b": expense("b", &[], None),
        } });

        let (next, summary) = merge(&current, &incoming);

        assert_eq!(next["expenses"]["a"]["tags"], json!(["Food"]));
        assert!(next["expenses"].get("b").is_some());
        assert_eq!(summary, MergeSummary { added: 1, skipped: 1, filled: 0, other_added: 0 });
    }

    #[test]
    fn merge_fills_only_empty_tags_and_group() {
        let current = json!({ "expenses": {
            "a": expense("a", &[], None),
            "b": expense("b", &["Food"], Some("Trip")),
        } });
        let incoming = json!({ "expenses": {
            "a": expense("a", &["Gas"], Some("Commute")),
            "b": expense("b", &["Gas"], Some("Other")),
        } });

        let (next, summary) = merge(&current, &incoming);

        assert_eq!(next["expenses"]["a"]["tags"], json!(["Gas"]));
        assert_eq!(next["expenses"]["a"]["group"], json!("Commute"));
        assert_eq!(next["expenses"]["b"]["tags"], json!(["Food"]));
        assert_eq!(next["expenses"]["b"]["group"], json!("Trip"));
        assert_eq!(summary.filled, 1);
    }

    #[test]
    fn merge_handles_other_collections_and_keeps_local_and_config_values() {
        let current = json!({
            "settings": { "navExpanded": true },
            "budgets": { "x": { "id": "x", "amount": 1 } },
            "custom_csv_definitions": [{ "id": "c1" }],
            "import_history": ["2026-01-01"],
            "forecast_config": { "startBalance": 10 },
        });
        let incoming = json!({
            "settings": { "navExpanded": false },
            "budgets": { "x": { "id": "x", "amount": 99 }, "y": { "id": "y", "amount": 2 } },
            "custom_csv_definitions": [{ "id": "c1", "name": "changed" }, { "id": "c2" }],
            "import_history": ["2026-01-01", "2026-02-01"],
            "forecast_config": { "startBalance": 500 },
            "rsu_vests": { "v": { "id": "v" } },
        });

        let (next, summary) = merge(&current, &incoming);

        assert_eq!(next["settings"], json!({ "navExpanded": true }));
        assert_eq!(next["budgets"]["x"]["amount"], json!(1));
        assert!(next["budgets"].get("y").is_some());
        assert_eq!(next["custom_csv_definitions"], json!([{ "id": "c1" }, { "id": "c2" }]));
        assert_eq!(next["import_history"], json!(["2026-01-01", "2026-02-01"]));
        assert_eq!(next["forecast_config"]["startBalance"], json!(10));
        assert!(next["rsu_vests"].get("v").is_some());
        assert_eq!(summary.other_added, 3);
    }

    #[test]
    fn replace_takes_incoming_but_keeps_local_only_keys() {
        let current = json!({
            "settings": { "navExpanded": true },
            "expenses": { "a": expense("a", &[], None) },
            "budgets": { "x": { "id": "x" } },
        });
        let incoming = json!({
            "settings": { "navExpanded": false },
            "expenses": { "b": expense("b", &[], None) },
        });

        let next = replace(&current, &incoming);

        assert_eq!(next["settings"], json!({ "navExpanded": true }));
        assert!(next["expenses"].get("a").is_none());
        assert!(next["expenses"].get("b").is_some());
        assert!(next.get("budgets").is_none());
    }
}
