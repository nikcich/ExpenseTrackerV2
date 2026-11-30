use crate::config::Credentials;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;

const SESSION_TTL: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const FAILURE_WINDOW: Duration = Duration::from_secs(60);
const MAX_FAILURES: usize = 5;

pub struct Auth {
    credentials: Option<Credentials>,
    sessions: Mutex<HashMap<String, Instant>>,
    failures: Mutex<HashMap<String, VecDeque<Instant>>>,
}

pub fn random_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("the OS random number generator is available");
    hex::encode(bytes)
}

impl Auth {
    pub fn new(credentials: Option<Credentials>) -> Self {
        Self {
            credentials,
            sessions: Mutex::default(),
            failures: Mutex::default(),
        }
    }

    pub fn required(&self) -> bool {
        self.credentials.is_some()
    }

    pub fn check_credentials(&self, username: &str, password: &str) -> bool {
        let Some(expected) = &self.credentials else { return true };
        let user_ok = username.as_bytes().ct_eq(expected.username.as_bytes());
        let pass_ok = password.as_bytes().ct_eq(expected.password.as_bytes());
        (user_ok & pass_ok).into()
    }

    pub fn create_session(&self) -> String {
        let token = random_token();
        if let Ok(mut sessions) = self.sessions.lock() {
            let now = Instant::now();
            sessions.retain(|_, expires| *expires > now);
            sessions.insert(token.clone(), now + SESSION_TTL);
        }
        token
    }

    pub fn is_authenticated(&self, token: Option<&str>) -> bool {
        if !self.required() {
            return true;
        }
        let Some(token) = token else { return false };
        self.sessions
            .lock()
            .ok()
            .and_then(|s| s.get(token).copied())
            .is_some_and(|expires| expires > Instant::now())
    }

    pub fn revoke(&self, token: &str) {
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.remove(token);
        }
    }

    pub fn retry_after(&self, client: &str) -> Option<Duration> {
        let mut failures = self.failures.lock().ok()?;
        let attempts = failures.get_mut(client)?;
        let now = Instant::now();
        while attempts.front().is_some_and(|t| now.duration_since(*t) > FAILURE_WINDOW) {
            attempts.pop_front();
        }
        if attempts.len() >= MAX_FAILURES {
            attempts.front().map(|oldest| FAILURE_WINDOW.saturating_sub(now.duration_since(*oldest)))
        } else {
            None
        }
    }

    pub fn record_failure(&self, client: &str) {
        if let Ok(mut failures) = self.failures.lock() {
            failures.entry(client.to_string()).or_default().push_back(Instant::now());
        }
    }

    pub fn clear_failures(&self, client: &str) {
        if let Ok(mut failures) = self.failures.lock() {
            failures.remove(client);
        }
    }
}
