mod app;
mod auth;
mod config;
mod host;

use app::AppState;
use auth::Auth;
use config::Config;
use host::WebHost;
use std::net::SocketAddr;
use std::sync::Arc;

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            sig.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() {
    let config = match Config::from_env() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("expense-tracker-server: {e}");
            std::process::exit(2);
        }
    };
    let web = match WebHost::open(config.data_dir.clone()) {
        Ok(w) => Arc::new(w),
        Err(e) => {
            eprintln!("expense-tracker-server: {e}");
            std::process::exit(1);
        }
    };
    if !config.static_dir.join("index.html").exists() {
        eprintln!(
            "expense-tracker-server: no web app found at {} (set STATIC_DIR)",
            config.static_dir.display()
        );
        std::process::exit(1);
    }

    let state = AppState {
        host: web.clone(),
        web,
        auth: Arc::new(Auth::new(config.credentials)),
        cookie_secure: config.cookie_secure,
        trust_proxy: config.trust_proxy,
    };
    let auth_note = if state.auth.required() { "login required" } else { "NO LOGIN (ALLOW_NO_AUTH)" };
    let router = app::router(state, &config.static_dir).into_make_service_with_connect_info::<SocketAddr>();

    let listener = match tokio::net::TcpListener::bind(config.addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("expense-tracker-server: cannot listen on {}: {e}", config.addr);
            std::process::exit(1);
        }
    };
    println!(
        "expense-tracker-server {} listening on http://{} ({auth_note}), data in {}",
        env!("CARGO_PKG_VERSION"),
        config.addr,
        config.data_dir.display()
    );
    if let Err(e) = axum::serve(listener, router).with_graceful_shutdown(shutdown_signal()).await {
        eprintln!("expense-tracker-server: {e}");
        std::process::exit(1);
    }
}
