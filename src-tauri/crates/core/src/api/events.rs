use crate::host::Host;

pub fn notify_store_changed(host: &dyn Host, key: &str) {
    host.emit_store_changed(key);
}
