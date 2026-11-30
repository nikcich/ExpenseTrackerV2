use std::net::SocketAddr;
use std::path::PathBuf;

pub struct Credentials {
    pub username: String,
    pub password: String,
}

pub struct Config {
    pub addr: SocketAddr,
    pub data_dir: PathBuf,
    pub static_dir: PathBuf,
    pub credentials: Option<Credentials>,
    pub cookie_secure: bool,
    pub trust_proxy: bool,
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

fn flag(name: &str) -> bool {
    matches!(env(name).as_deref(), Some("1" | "true" | "TRUE" | "yes"))
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let bind = env("BIND").unwrap_or_else(|| "0.0.0.0".to_string());
        let port = env("PORT").unwrap_or_else(|| "8080".to_string());
        let addr: SocketAddr = format!("{bind}:{port}")
            .parse()
            .map_err(|e| format!("Invalid BIND/PORT ({bind}:{port}): {e}"))?;

        let credentials = match (env("AUTH_USERNAME"), env("AUTH_PASSWORD")) {
            (Some(username), Some(password)) => Some(Credentials { username, password }),
            (None, None) => None,
            _ => return Err("Set both AUTH_USERNAME and AUTH_PASSWORD, or neither.".to_string()),
        };
        if credentials.is_none() && !flag("ALLOW_NO_AUTH") {
            return Err(
                "Refusing to start without a login. Set AUTH_USERNAME and AUTH_PASSWORD, \
                 or set ALLOW_NO_AUTH=true if this server is only reachable by you."
                    .to_string(),
            );
        }

        Ok(Self {
            addr,
            data_dir: PathBuf::from(env("DATA_DIR").unwrap_or_else(|| "/data".to_string())),
            static_dir: PathBuf::from(env("STATIC_DIR").unwrap_or_else(|| "./dist-web".to_string())),
            credentials,
            cookie_secure: flag("COOKIE_SECURE"),
            trust_proxy: flag("TRUST_PROXY"),
        })
    }
}

pub fn app_version() -> String {
    env("APP_VERSION").unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string())
}
