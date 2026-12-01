use crate::auth::{random_token, Auth};
use crate::host::{ServerEvent, WebHost};
use axum::body::Bytes;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use expense_core::api::dispatch::dispatch;
use expense_core::host::HostRef;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::convert::Infallible;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, SystemTime};
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tower_http::services::{ServeDir, ServeFile};

const SESSION_COOKIE: &str = "session";
const MAX_INVOKE_BYTES: usize = 512 * 1024 * 1024;
const MAX_UPLOAD_BYTES: usize = 64 * 1024 * 1024;
const UPLOAD_TTL: Duration = Duration::from_secs(60 * 60);

#[derive(Clone)]
pub struct AppState {
    pub web: Arc<WebHost>,
    pub host: HostRef,
    pub auth: Arc<Auth>,
    pub cookie_secure: bool,
    pub trust_proxy: bool,
}

pub fn router(state: AppState, static_dir: &std::path::Path) -> Router {
    let protected = Router::new()
        .route("/invoke/{command}", post(invoke).layer(DefaultBodyLimit::max(MAX_INVOKE_BYTES)))
        .route("/upload", post(upload).layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES)))
        .route("/events", get(events))
        .route("/version", get(version))
        .route("/logout", post(logout))
        .route_layer(middleware::from_fn_with_state(state.clone(), require_auth));

    let api = Router::new()
        .route("/login", post(login))
        .route("/session", get(session))
        .route("/health", get(|| async { "ok" }))
        .merge(protected);

    let index = static_dir.join("index.html");
    Router::new()
        .nest("/api", api)
        .fallback_service(ServeDir::new(static_dir).fallback(ServeFile::new(index)))
        .layer(middleware::from_fn(same_origin_only))
        .with_state(state)
}

fn session_token(headers: &HeaderMap) -> Option<String> {
    let cookies = headers.get(header::COOKIE)?.to_str().ok()?;
    cookies
        .split(';')
        .filter_map(|c| c.trim().split_once('='))
        .find(|(name, _)| *name == SESSION_COOKIE)
        .map(|(_, value)| value.to_string())
}

async fn require_auth(State(state): State<AppState>, request: Request, next: Next) -> Response {
    if state.auth.is_authenticated(session_token(request.headers()).as_deref()) {
        next.run(request).await
    } else {
        (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Login required" }))).into_response()
    }
}

async fn same_origin_only(request: Request, next: Next) -> Response {
    if !matches!(*request.method(), Method::GET | Method::HEAD | Method::OPTIONS) {
        let origin_host = request
            .headers()
            .get(header::ORIGIN)
            .and_then(|v| v.to_str().ok())
            .map(|o| o.split_once("://").map_or(o, |(_, rest)| rest));
        let host = request.headers().get(header::HOST).and_then(|v| v.to_str().ok());
        if let (Some(origin), Some(host)) = (origin_host, host) {
            if origin != host {
                return (StatusCode::FORBIDDEN, Json(json!({ "error": "Cross-origin request blocked" })))
                    .into_response();
            }
        }
    }
    next.run(request).await
}

fn client_key(state: &AppState, peer: SocketAddr, headers: &HeaderMap) -> String {
    if state.trust_proxy {
        if let Some(forwarded) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
        {
            return forwarded.trim().to_string();
        }
    }
    peer.ip().to_string()
}

fn cookie(state: &AppState, value: &str, max_age: u64) -> HeaderValue {
    let secure = if state.cookie_secure { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "{SESSION_COOKIE}={value}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}{secure}"
    ))
    .expect("cookie is valid ASCII")
}

#[derive(Deserialize)]
struct LoginBody {
    username: String,
    password: String,
}

async fn login(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(body): Json<LoginBody>,
) -> Response {
    let client = client_key(&state, peer, &headers);
    if let Some(wait) = state.auth.retry_after(&client) {
        let mut response = (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({ "error": "Too many attempts. Try again in a minute." })),
        )
            .into_response();
        if let Ok(value) = HeaderValue::from_str(&wait.as_secs().max(1).to_string()) {
            response.headers_mut().insert(header::RETRY_AFTER, value);
        }
        return response;
    }

    if !state.auth.check_credentials(&body.username, &body.password) {
        state.auth.record_failure(&client);
        tokio::time::sleep(Duration::from_millis(500)).await;
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "Wrong username or password" }))).into_response();
    }

    state.auth.clear_failures(&client);
    let token = state.auth.create_session();
    let mut response = Json(json!({ "ok": true })).into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, cookie(&state, &token, 7 * 24 * 60 * 60));
    response
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(token) = session_token(&headers) {
        state.auth.revoke(&token);
    }
    let mut response = Json(json!({ "ok": true })).into_response();
    response.headers_mut().insert(header::SET_COOKIE, cookie(&state, "", 0));
    response
}

async fn session(State(state): State<AppState>, headers: HeaderMap) -> Json<Value> {
    Json(json!({
        "authRequired": state.auth.required(),
        "authenticated": state.auth.is_authenticated(session_token(&headers).as_deref()),
    }))
}

async fn version() -> Json<Value> {
    Json(json!({ "version": crate::config::app_version() }))
}

async fn invoke(
    State(state): State<AppState>,
    Path(command): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let profile = headers.get("x-profile").and_then(|v| v.to_str().ok());
    let args: Value = if body.iter().all(u8::is_ascii_whitespace) {
        json!({})
    } else {
        match serde_json::from_slice(&body) {
            Ok(v) => v,
            Err(e) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "error": format!("Invalid JSON: {e}") })))
                    .into_response()
            }
        }
    };
    match dispatch(&state.host, profile, &command, &args).await {
        Some(response) => Json(response).into_response(),
        None => (StatusCode::NOT_FOUND, Json(json!({ "error": format!("Unknown command: {command}") })))
            .into_response(),
    }
}

fn upload_file_name(requested: &str) -> String {
    let requested = requested.rsplit(['/', '\\']).next().unwrap_or(requested);
    let (stem, ext) = requested.rsplit_once('.').unwrap_or((requested, "csv"));
    let clean = |s: &str, max: usize| -> String {
        s.chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
            .take(max)
            .collect()
    };
    let stem = clean(stem, 40);
    let ext = clean(ext, 8);
    let ext = if ext.is_empty() { "csv".to_string() } else { ext.to_lowercase() };
    format!("{}.{}", if stem.is_empty() { "upload" } else { &stem }, ext)
}

fn prune_uploads(dir: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let expired = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|modified| SystemTime::now().duration_since(modified).ok())
            .is_some_and(|age| age > UPLOAD_TTL);
        if expired {
            let _ = std::fs::remove_dir_all(entry.path()).or_else(|_| std::fs::remove_file(entry.path()));
        }
    }
}

async fn upload(State(state): State<AppState>, Query(query): Query<HashMap<String, String>>, body: Bytes) -> Response {
    let dir = state.web.uploads_dir().to_path_buf();
    let name = upload_file_name(query.get("name").map(String::as_str).unwrap_or("upload.csv"));
    let result = tokio::task::spawn_blocking(move || {
        prune_uploads(&dir);
        let folder = dir.join(&random_token()[..16]);
        std::fs::create_dir_all(&folder)?;
        let path = folder.join(&name);
        std::fs::write(&path, &body).map(|_| path)
    })
    .await;
    match result {
        Ok(Ok(path)) => Json(json!({ "path": path.to_string_lossy() })).into_response(),
        _ => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": "Could not store the upload" })))
            .into_response(),
    }
}

async fn events(State(state): State<AppState>) -> Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>> {
    let stream = BroadcastStream::new(state.web.subscribe()).filter_map(|event| {
        let event = event.ok()?;
        let sse = match event {
            ServerEvent::StoreChanged { profile, key } => Event::default()
                .event("store-changed")
                .json_data(json!({ "profile": profile, "key": key })),
            ServerEvent::Share(value) => Event::default().event("share-event").json_data(value),
        };
        sse.ok().map(Ok)
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Credentials;
    use axum::body::Body;
    use axum::http::Request as HttpRequest;
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    struct Fixture {
        _dir: tempfile::TempDir,
        app: Router,
        state: AppState,
    }

    fn fixture(auth: bool) -> Fixture {
        let dir = tempfile::tempdir().unwrap();
        let static_dir = dir.path().join("static");
        std::fs::create_dir_all(&static_dir).unwrap();
        std::fs::write(static_dir.join("index.html"), "<html>app</html>").unwrap();
        let web = Arc::new(WebHost::open(dir.path().join("data")).unwrap());
        let credentials = auth.then(|| Credentials { username: "me".into(), password: "secret".into() });
        let state = AppState {
            host: web.clone(),
            web,
            auth: Arc::new(Auth::new(credentials)),
            cookie_secure: false,
            trust_proxy: false,
        };
        Fixture { app: router(state.clone(), &static_dir), state, _dir: dir }
    }

    fn peer() -> ConnectInfo<SocketAddr> {
        ConnectInfo("127.0.0.1:5000".parse().unwrap())
    }

    async fn send(app: &Router, mut req: HttpRequest<Body>) -> (StatusCode, HeaderMap, Value) {
        req.extensions_mut().insert(peer());
        let res = app.clone().oneshot(req).await.unwrap();
        let (parts, body) = res.into_parts();
        let bytes = body.collect().await.unwrap().to_bytes();
        let value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (parts.status, parts.headers, value)
    }

    fn post_json(uri: &str, body: Value, cookie: Option<&str>) -> HttpRequest<Body> {
        let mut req = HttpRequest::builder()
            .method("POST")
            .uri(uri)
            .header("content-type", "application/json")
            .header("host", "localhost");
        if let Some(c) = cookie {
            req = req.header("cookie", format!("session={c}"));
        }
        req.body(Body::from(body.to_string())).unwrap()
    }

    async fn login_cookie(app: &Router) -> String {
        let (status, headers, _) =
            send(app, post_json("/api/login", json!({"username": "me", "password": "secret"}), None)).await;
        assert_eq!(status, StatusCode::OK);
        let set = headers.get(header::SET_COOKIE).unwrap().to_str().unwrap().to_string();
        assert!(set.contains("HttpOnly") && set.contains("SameSite=Strict"));
        set.split(';').next().unwrap().trim_start_matches("session=").to_string()
    }

    #[tokio::test]
    async fn api_requires_a_login() {
        let f = fixture(true);
        let (status, _, _) = send(&f.app, post_json("/api/invoke/export_all_data", json!({}), None)).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        let (status, _, _) = send(&f.app, post_json("/api/invoke/export_all_data", json!({}), Some("forged"))).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn wrong_password_is_rejected_and_throttled() {
        let f = fixture(true);
        for _ in 0..5 {
            let (status, _, _) =
                send(&f.app, post_json("/api/login", json!({"username": "me", "password": "nope"}), None)).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED);
        }
        let (status, _, _) =
            send(&f.app, post_json("/api/login", json!({"username": "me", "password": "secret"}), None)).await;
        assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    }

    #[tokio::test]
    async fn store_round_trips_after_login() {
        let f = fixture(true);
        let cookie = login_cookie(&f.app).await;
        let (_, _, set) = send(
            &f.app,
            post_json("/api/invoke/store_set_json_value", json!({"key": "budgets", "value": [1, 2]}), Some(&cookie)),
        )
        .await;
        assert_eq!(set["status"], 200);
        let (_, _, got) =
            send(&f.app, post_json("/api/invoke/store_get_json_value", json!({"key": "budgets"}), Some(&cookie))).await;
        assert_eq!(got["message"], json!([1, 2]));

        let reopened = fixture_reload(&f);
        assert_eq!(reopened, Some(json!([1, 2])));
    }

    fn fixture_reload(f: &Fixture) -> Option<Value> {
        let kv = expense_core::store::kv::FileKv::open(f.state.web.app_data_dir_for_tests().join("store.json")).unwrap();
        use expense_core::store::kv::KvStore;
        kv.get("profile:default").and_then(|d| d.get("budgets").cloned())
    }

    #[tokio::test]
    async fn unknown_commands_and_bad_args_are_clean_errors() {
        let f = fixture(false);
        let (status, _, _) = send(&f.app, post_json("/api/invoke/nope", json!({}), None)).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        let (status, _, body) = send(&f.app, post_json("/api/invoke/remove_expense", json!({}), None)).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], 500);
    }

    #[tokio::test]
    async fn file_commands_cannot_leave_the_uploads_folder() {
        let f = fixture(false);
        for path in ["/etc/passwd", "../store.json", "/etc/hosts"] {
            let (_, _, body) = send(&f.app, post_json("/api/invoke/read_text_file", json!({"path": path}), None)).await;
            assert_eq!(body["status"], 500, "{path} should be refused");
            let (_, _, body) = send(
                &f.app,
                post_json("/api/invoke/save_csv_to_path", json!({"path": path, "content": "x"}), None),
            )
            .await;
            assert_eq!(body["status"], 500, "{path} should not be writable");
        }
    }

    #[tokio::test]
    async fn uploaded_csv_can_be_read_back_by_path() {
        let f = fixture(false);
        let mut req = HttpRequest::builder()
            .method("POST")
            .uri("/api/upload?name=..%2F..%2Fbank%20export.csv")
            .header("host", "localhost")
            .body(Body::from("a,b\n1,2\n"))
            .unwrap();
        req.extensions_mut().insert(peer());
        let res = f.app.clone().oneshot(req).await.unwrap();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let path = serde_json::from_slice::<Value>(&bytes).unwrap()["path"].as_str().unwrap().to_string();
        assert!(path.starts_with(f.state.web.uploads_dir().to_str().unwrap()));
        assert!(path.ends_with("/bankexport.csv"), "{path}");

        let (_, _, body) = send(&f.app, post_json("/api/invoke/read_csv_preview", json!({"path": path, "rows": 5}), None)).await;
        assert_eq!(body["status"], 200);
        assert_eq!(body["message"], json!([["a", "b"], ["1", "2"]]));
    }

    #[tokio::test]
    async fn cross_origin_posts_are_blocked() {
        let f = fixture(false);
        let mut req = post_json("/api/invoke/export_all_data", json!({}), None);
        req.headers_mut().insert(header::ORIGIN, HeaderValue::from_static("https://evil.example"));
        let (status, _, _) = send(&f.app, req).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
    }

    fn with_profile(mut req: HttpRequest<Body>, profile: &str) -> HttpRequest<Body> {
        req.headers_mut().insert("x-profile", HeaderValue::from_str(profile).unwrap());
        req
    }

    #[tokio::test]
    async fn the_profile_header_selects_which_data_you_see() {
        let f = fixture(false);
        let (_, _, created) = send(&f.app, post_json("/api/invoke/profile_create", json!({"name": "Mom"}), None)).await;
        let mom = created["message"]["id"].as_str().unwrap().to_string();

        send(&f.app, post_json("/api/invoke/store_set_json_value", json!({"key": "budgets", "value": ["dad"]}), None)).await;
        send(
            &f.app,
            with_profile(post_json("/api/invoke/store_set_json_value", json!({"key": "budgets", "value": ["mom"]}), None), &mom),
        )
        .await;

        let (_, _, dad) = send(&f.app, post_json("/api/invoke/store_get_json_value", json!({"key": "budgets"}), None)).await;
        let (_, _, mom_value) = send(
            &f.app,
            with_profile(post_json("/api/invoke/store_get_json_value", json!({"key": "budgets"}), None), &mom),
        )
        .await;
        assert_eq!(dad["message"], json!(["dad"]));
        assert_eq!(mom_value["message"], json!(["mom"]));

        let (status, _, ghost) = send(
            &f.app,
            with_profile(post_json("/api/invoke/store_get_json_value", json!({"key": "budgets"}), None), "ghost"),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(ghost["status"], 404);
    }

    #[tokio::test]
    async fn profile_and_migration_commands_need_a_login() {
        let f = fixture(true);
        for command in ["profiles_list", "profile_create", "legacy_data_state", "legacy_data_migrate"] {
            let (status, _, _) = send(&f.app, post_json(&format!("/api/invoke/{command}"), json!({}), None)).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED, "{command}");
        }
        let cookie = login_cookie(&f.app).await;
        let (_, _, list) = send(&f.app, post_json("/api/invoke/profiles_list", json!({}), Some(&cookie))).await;
        assert_eq!(list["message"]["profiles"][0]["id"], "default");
        let (_, _, legacy) = send(&f.app, post_json("/api/invoke/legacy_data_state", json!({}), Some(&cookie))).await;
        assert_eq!(legacy["message"]["present"], false);
    }

    #[tokio::test]
    async fn serves_the_app_and_falls_back_to_index() {
        let f = fixture(true);
        for uri in ["/", "/some/client/route"] {
            let mut req = HttpRequest::builder().uri(uri).body(Body::empty()).unwrap();
            req.extensions_mut().insert(peer());
            let res = f.app.clone().oneshot(req).await.unwrap();
            assert_eq!(res.status(), StatusCode::OK);
            let bytes = res.into_body().collect().await.unwrap().to_bytes();
            assert_eq!(&bytes[..], b"<html>app</html>");
        }
    }
}
