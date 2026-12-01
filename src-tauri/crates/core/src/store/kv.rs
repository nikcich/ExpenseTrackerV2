use serde_json::{Map, Value};
use std::error::Error as StdError;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub trait KvStore: Send + Sync {
    fn get(&self, key: &str) -> Option<Value>;
    fn set(&self, key: &str, value: Value);
    fn remove(&self, key: &str);
    fn save(&self) -> Result<(), Box<dyn StdError>>;
}

pub struct FileKv {
    path: PathBuf,
    data: Mutex<Map<String, Value>>,
}

impl FileKv {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref().to_path_buf();
        let data = match std::fs::read(&path) {
            Ok(bytes) if bytes.iter().all(u8::is_ascii_whitespace) => Map::new(),
            Ok(bytes) => match serde_json::from_slice::<Value>(&bytes) {
                Ok(Value::Object(map)) => map,
                Ok(_) => return Err(format!("{} is not a JSON object", path.display())),
                Err(e) => return Err(format!("{} is not valid JSON: {e}", path.display())),
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Map::new(),
            Err(e) => return Err(format!("Could not read {}: {e}", path.display())),
        };
        Ok(Self {
            path,
            data: Mutex::new(data),
        })
    }
}

impl KvStore for FileKv {
    fn get(&self, key: &str) -> Option<Value> {
        self.data.lock().ok()?.get(key).cloned()
    }

    fn set(&self, key: &str, value: Value) {
        if let Ok(mut data) = self.data.lock() {
            data.insert(key.to_string(), value);
        }
    }

    fn remove(&self, key: &str) {
        if let Ok(mut data) = self.data.lock() {
            data.remove(key);
        }
    }

    fn save(&self) -> Result<(), Box<dyn StdError>> {
        let data = self.data.lock().map_err(|_| "store lock poisoned")?;
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(&*data)?)?;
        std::fs::rename(&tmp, &self.path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn round_trips_through_disk() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("store.json");
        let kv = FileKv::open(&path).unwrap();
        assert!(kv.get("store_data").is_none());
        kv.set("store_data", json!({"expenses": {}}));
        kv.save().unwrap();

        let reopened = FileKv::open(&path).unwrap();
        assert_eq!(reopened.get("store_data"), Some(json!({"expenses": {}})));
    }

    #[test]
    fn remove_deletes_a_key() {
        let dir = tempfile::tempdir().unwrap();
        let kv = FileKv::open(dir.path().join("store.json")).unwrap();
        kv.set("a", json!(1));
        kv.set("b", json!(2));
        kv.remove("a");
        assert!(kv.get("a").is_none());
        assert_eq!(kv.get("b"), Some(json!(2)));
    }

    #[test]
    fn rejects_a_corrupt_file_instead_of_overwriting_it() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("store.json");
        std::fs::write(&path, "{not json").unwrap();
        assert!(FileKv::open(&path).is_err());
    }
}
