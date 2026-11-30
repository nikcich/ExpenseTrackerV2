mod merge;
mod protocol;
mod transfer;

use crate::model::response::Response;
use chacha20poly1305::aead::rand_core::RngCore;
use chacha20poly1305::aead::OsRng;
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use protocol::{pair_as_receiver, pair_as_sender, HandshakeError, Message, TransferSummary, SERVICE_TYPE};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use std::time::Duration;
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, Manager};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;
use tokio::time::timeout;
use transfer::{ReceiveDecision, CHUNK_BYTES, MAX_PAYLOAD_BYTES};

const SHARE_EVENT: &str = "share-event";

enum Received {
    Applied(transfer::Applied),
    Saved(transfer::SavedFile),
}
const MAX_WRONG_CODES: u32 = 3;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(15);
const DECISION_TIMEOUT: Duration = Duration::from_secs(60);
const TRANSFER_TIMEOUT: Duration = Duration::from_secs(30);
const APPLY_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Default)]
pub struct ShareState {
    daemon: Mutex<Option<ServiceDaemon>>,
    receive: Mutex<Option<ReceiveSession>>,
    browse: Mutex<Option<JoinHandle<()>>>,
    pending: Mutex<HashMap<String, oneshot::Sender<ReceiveDecision>>>,
}

struct ReceiveSession {
    fullname: String,
    task: JoinHandle<()>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharePeer {
    id: String,
    name: String,
    addresses: Vec<String>,
    port: u16,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum ShareEvent {
    PeerFound { peer: SharePeer },
    #[serde(rename_all = "camelCase")]
    PeerLost { id: String },
    #[serde(rename_all = "camelCase")]
    Offer { offer_id: String, from_name: String, summary: TransferSummary },
    #[serde(rename_all = "camelCase")]
    OfferExpired { offer_id: String },
    #[serde(rename_all = "camelCase")]
    Applied { offer_id: String, from_name: String, message: String, backup_path: String },
    #[serde(rename_all = "camelCase")]
    Saved { offer_id: String, from_name: String, message: String, path: String },
    #[serde(rename_all = "camelCase")]
    TransferFailed { offer_id: String, from_name: String, reason: String },
    #[serde(rename_all = "camelCase")]
    Pinged { from_name: String },
    BackupsChanged,
    ReceiveStopped { reason: String },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ReceiveInfo {
    code: String,
    device_name: String,
    port: u16,
}

#[derive(Serialize)]
struct SendResult {
    accepted: bool,
    message: String,
}

pub fn backup_before_import(app: &AppHandle) -> Result<String, String> {
    let path = transfer::backup_current(app, transfer::BackupReason::Import)?;
    emit(app, ShareEvent::BackupsChanged);
    Ok(path)
}

fn emit(app: &AppHandle, event: ShareEvent) {
    let _ = app.emit(SHARE_EVENT, event);
}

fn device_name() -> String {
    let raw = gethostname::gethostname().to_string_lossy().into_owned();
    raw.trim_end_matches(".local").to_string()
}

fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    OsRng.fill_bytes(&mut buf);
    hex::encode(buf)
}

fn random_code() -> String {
    format!("{:06}", OsRng.next_u32() % 1_000_000)
}

fn mdns_host_label(name: &str) -> String {
    let label: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    format!("{}.local.", label.trim_matches('-'))
}

fn with_daemon<T>(state: &ShareState, f: impl FnOnce(&ServiceDaemon) -> Result<T, String>) -> Result<T, String> {
    let mut guard = state.daemon.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(ServiceDaemon::new().map_err(|e| format!("mDNS unavailable: {e}"))?);
    }
    f(guard.as_ref().expect("daemon initialised above"))
}

fn stop_receive_session(state: &ShareState) {
    let session = state.receive.lock().ok().and_then(|mut g| g.take());
    if let Some(session) = session {
        session.task.abort();
        if let Ok(guard) = state.daemon.lock() {
            if let Some(daemon) = guard.as_ref() {
                let _ = daemon.unregister(&session.fullname);
            }
        }
    }
    if let Ok(mut pending) = state.pending.lock() {
        pending.clear();
    }
}

#[tauri::command]
pub async fn share_start_receiving(app: AppHandle) -> Response {
    let state = app.state::<ShareState>();
    stop_receive_session(&state);

    let listener = match TcpListener::bind("0.0.0.0:0").await {
        Ok(l) => l,
        Err(e) => return Response::err(format!("Could not open a port: {e}"), Option::<()>::None),
    };
    let port = match listener.local_addr() {
        Ok(a) => a.port(),
        Err(e) => return Response::err(e.to_string(), Option::<()>::None),
    };

    let name = device_name();
    let code = random_code();
    let instance = format!("{name} {}", random_hex(2));
    let txt = [("name", name.as_str())];

    let registered = ServiceInfo::new(SERVICE_TYPE, &instance, &mdns_host_label(&name), "", port, &txt[..])
        .map(|info| info.enable_addr_auto())
        .map_err(|e| e.to_string())
        .and_then(|info| {
            let fullname = info.get_fullname().to_string();
            with_daemon(&state, |d| d.register(info).map_err(|e| e.to_string()))?;
            Ok(fullname)
        });
    let fullname = match registered {
        Ok(f) => f,
        Err(e) => return Response::err(format!("Could not advertise on the network: {e}"), Option::<()>::None),
    };

    let task = tauri::async_runtime::spawn(accept_loop(app.clone(), listener, code.clone(), name.clone()));
    if let Ok(mut guard) = state.receive.lock() {
        *guard = Some(ReceiveSession { fullname, task });
    }

    Response::ok(
        "Receiving".to_string(),
        ReceiveInfo { code, device_name: name, port },
    )
}

#[tauri::command]
pub fn share_stop_receiving(app: AppHandle) -> Response {
    stop_receive_session(&app.state::<ShareState>());
    Response::ok("Stopped receiving".to_string(), Option::<()>::None)
}

#[tauri::command]
pub fn share_start_discovery(app: AppHandle) -> Response {
    let state = app.state::<ShareState>();
    if let Ok(mut guard) = state.browse.lock() {
        if let Some(task) = guard.take() {
            task.abort();
        }
    }
    let _ = with_daemon(&state, |d| d.stop_browse(SERVICE_TYPE).map_err(|e| e.to_string()));

    let events = match with_daemon(&state, |d| d.browse(SERVICE_TYPE).map_err(|e| e.to_string())) {
        Ok(rx) => rx,
        Err(e) => return Response::err(format!("Could not scan the network: {e}"), Option::<()>::None),
    };

    let app_handle = app.clone();
    let task = tauri::async_runtime::spawn(async move {
        while let Ok(event) = events.recv_async().await {
            match event {
                ServiceEvent::ServiceResolved(info) => {
                    if is_own_instance(&app_handle, &info.fullname) {
                        continue;
                    }
                    let mut ips: Vec<IpAddr> = info.addresses.iter().map(|a| a.to_ip_addr()).collect();
                    ips.sort_by_key(|ip| (ip.is_ipv6(), ip.is_loopback()));
                    let name = info
                        .txt_properties
                        .get_property_val_str("name")
                        .map(str::to_string)
                        .unwrap_or_else(|| info.fullname.clone());
                    emit(
                        &app_handle,
                        ShareEvent::PeerFound {
                            peer: SharePeer {
                                id: info.fullname.clone(),
                                name,
                                addresses: ips.iter().map(IpAddr::to_string).collect(),
                                port: info.port,
                            },
                        },
                    );
                }
                ServiceEvent::ServiceRemoved(_, fullname) => {
                    emit(&app_handle, ShareEvent::PeerLost { id: fullname });
                }
                _ => {}
            }
        }
    });

    if let Ok(mut guard) = state.browse.lock() {
        *guard = Some(task);
    }
    Response::ok("Scanning".to_string(), Option::<()>::None)
}

#[tauri::command]
pub fn share_stop_discovery(app: AppHandle) -> Response {
    let state = app.state::<ShareState>();
    if let Ok(mut guard) = state.browse.lock() {
        if let Some(task) = guard.take() {
            task.abort();
        }
    }
    if let Ok(guard) = state.daemon.lock() {
        if let Some(daemon) = guard.as_ref() {
            let _ = daemon.stop_browse(SERVICE_TYPE);
        }
    }
    Response::ok("Stopped scanning".to_string(), Option::<()>::None)
}

#[tauri::command]
pub fn share_respond_offer(app: AppHandle, offer_id: String, decision: ReceiveDecision) -> Response {
    let state = app.state::<ShareState>();
    let sender = state.pending.lock().ok().and_then(|mut p| p.remove(&offer_id));
    match sender.map(|tx| tx.send(decision)) {
        Some(Ok(())) => Response::ok("Response sent".to_string(), Option::<()>::None),
        _ => Response::err("This offer has expired".to_string(), Option::<()>::None),
    }
}

#[tauri::command]
pub async fn share_send_data(app: AppHandle, peer: SharePeer, code: String) -> Response {
    match send_data(&app, &peer, code.trim()).await {
        Ok(result) => Response::ok(
            if result.accepted { "Accepted" } else { "Declined" }.to_string(),
            result,
        ),
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

#[tauri::command]
pub async fn share_test_connection(peer: SharePeer, code: String) -> Response {
    match test_connection(&peer, code.trim()).await {
        Ok(result) => Response::ok("Connected".to_string(), result),
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

#[tauri::command]
pub fn share_list_backups(app: AppHandle) -> Response {
    match transfer::list_backups(&app) {
        Ok(backups) => Response::ok("Backups".to_string(), backups),
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

#[tauri::command]
pub fn share_restore_backup(app: AppHandle, path: String) -> Response {
    match transfer::restore_backup(&app, &path) {
        Ok(()) => {
            emit(&app, ShareEvent::BackupsChanged);
            Response::ok("Restored previous data".to_string(), Option::<()>::None)
        }
        Err(e) => Response::err(e, Option::<()>::None),
    }
}

fn is_own_instance(app: &AppHandle, fullname: &str) -> bool {
    app.state::<ShareState>()
        .receive
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|s| s.fullname == fullname))
        .unwrap_or(false)
}

async fn connect_any(peer: &SharePeer) -> Result<TcpStream, String> {
    let mut last_err = "Peer has no addresses".to_string();
    for addr in &peer.addresses {
        let Ok(ip) = addr.parse::<IpAddr>() else { continue };
        match timeout(CONNECT_TIMEOUT, TcpStream::connect((ip, peer.port))).await {
            Ok(Ok(stream)) => return Ok(stream),
            Ok(Err(e)) => last_err = e.to_string(),
            Err(_) => last_err = "Connection timed out".to_string(),
        }
    }
    Err(format!("Could not reach {}: {last_err}", peer.name))
}

async fn connect_and_pair(peer: &SharePeer, code: &str) -> Result<protocol::Paired, String> {
    let stream = connect_any(peer).await?;
    timeout(HANDSHAKE_TIMEOUT, pair_as_sender(stream, code, &device_name()))
        .await
        .map_err(|_| "Pairing timed out".to_string())?
        .map_err(|e| match e {
            HandshakeError::WrongCode => "Wrong code — check the code shown on the other device".to_string(),
            other => format!("Pairing failed: {other}"),
        })
}

async fn test_connection(peer: &SharePeer, code: &str) -> Result<SendResult, String> {
    let mut paired = connect_and_pair(peer, code).await?;
    paired.channel.send(&Message::Ping).await?;
    match timeout(TRANSFER_TIMEOUT, paired.channel.recv()).await {
        Ok(Ok(Message::Pong)) => Ok(SendResult {
            accepted: true,
            message: format!("Connected to {} — code verified and the channel is encrypted", paired.peer_name),
        }),
        Ok(Ok(other)) => Err(format!("Unexpected reply: {other:?}")),
        Ok(Err(e)) => Err(e),
        Err(_) => Err("The other device didn't answer the test".to_string()),
    }
}

async fn send_data(app: &AppHandle, peer: &SharePeer, code: &str) -> Result<SendResult, String> {
    let outgoing = transfer::build_outgoing(app)?;
    let mut paired = connect_and_pair(peer, code).await?;

    paired
        .channel
        .send(&Message::Offer {
            summary: outgoing.summary,
        })
        .await?;

    let decision = timeout(DECISION_TIMEOUT + Duration::from_secs(5), paired.channel.recv())
        .await
        .map_err(|_| "The other device didn't respond in time".to_string())??;
    match decision {
        Message::Decision { accepted: false } => {
            return Ok(SendResult {
                accepted: false,
                message: format!("{} declined", paired.peer_name),
            })
        }
        Message::Decision { accepted: true } => {}
        other => return Err(format!("Unexpected reply: {other:?}")),
    }

    let chunks: Vec<&[u8]> = outgoing.bytes.chunks(CHUNK_BYTES).collect();
    paired
        .channel
        .send(&Message::PayloadHeader {
            total_bytes: outgoing.bytes.len() as u64,
            chunk_count: chunks.len() as u32,
            hash: blake3::hash(&outgoing.bytes).to_hex().to_string(),
        })
        .await?;
    for chunk in chunks {
        paired.channel.send_bytes(chunk).await?;
    }

    match timeout(APPLY_TIMEOUT, paired.channel.recv()).await {
        Ok(Ok(Message::Done { applied: true, message })) => Ok(SendResult {
            accepted: true,
            message: format!("{}: {message}", paired.peer_name),
        }),
        Ok(Ok(Message::Done { applied: false, message })) => {
            Err(format!("{} couldn't apply the data: {message}", paired.peer_name))
        }
        Ok(Ok(other)) => Err(format!("Unexpected reply: {other:?}")),
        Ok(Err(e)) => Err(e),
        Err(_) => Err("The other device didn't confirm in time".to_string()),
    }
}

async fn accept_loop(app: AppHandle, listener: TcpListener, code: String, my_name: String) {
    let mut wrong_codes = 0;
    loop {
        let Ok((stream, _)) = listener.accept().await else { continue };
        let connection = tauri::async_runtime::spawn({
            let app = app.clone();
            let code = code.clone();
            let my_name = my_name.clone();
            async move { handle_connection(&app, stream, &code, &my_name).await }
        });
        if let Ok(Err(HandshakeError::WrongCode)) = connection.await {
            wrong_codes += 1;
            if wrong_codes >= MAX_WRONG_CODES {
                emit(
                    &app,
                    ShareEvent::ReceiveStopped {
                        reason: "Too many wrong pairing codes — receiving was turned off".to_string(),
                    },
                );
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    stop_receive_session(&app_handle.state::<ShareState>());
                });
                return;
            }
        }
    }
}

async fn handle_connection(
    app: &AppHandle,
    stream: TcpStream,
    code: &str,
    my_name: &str,
) -> Result<(), HandshakeError> {
    let mut paired = timeout(HANDSHAKE_TIMEOUT, pair_as_receiver(stream, code, my_name))
        .await
        .map_err(|_| HandshakeError::Other("Pairing timed out".to_string()))??;

    let summary = match timeout(TRANSFER_TIMEOUT, paired.channel.recv()).await {
        Ok(Ok(Message::Offer { summary })) => summary,
        Ok(Ok(Message::Ping)) => {
            paired.channel.send(&Message::Pong).await.map_err(HandshakeError::Other)?;
            emit(app, ShareEvent::Pinged { from_name: paired.peer_name });
            return Ok(());
        }
        _ => return Err(HandshakeError::Other("Expected an offer".to_string())),
    };

    let offer_id = random_hex(8);
    let (tx, rx) = oneshot::channel();
    if let Ok(mut pending) = app.state::<ShareState>().pending.lock() {
        pending.insert(offer_id.clone(), tx);
    }
    emit(
        app,
        ShareEvent::Offer {
            offer_id: offer_id.clone(),
            from_name: paired.peer_name.clone(),
            summary,
        },
    );

    let decision = match timeout(DECISION_TIMEOUT, rx).await {
        Ok(Ok(decision)) => decision,
        _ => {
            if let Ok(mut pending) = app.state::<ShareState>().pending.lock() {
                pending.remove(&offer_id);
            }
            emit(app, ShareEvent::OfferExpired { offer_id: offer_id.clone() });
            ReceiveDecision::Decline
        }
    };

    let accepted = decision != ReceiveDecision::Decline;
    paired
        .channel
        .send(&Message::Decision { accepted })
        .await
        .map_err(HandshakeError::Other)?;
    if !accepted {
        return Ok(());
    }

    let outcome = match receive_payload(&mut paired.channel).await {
        Ok(bytes) => transfer::parse_incoming(&bytes).and_then(|payload| match decision {
            ReceiveDecision::Save => {
                transfer::save_to_file(app, &payload, &paired.peer_name).map(Received::Saved)
            }
            _ => transfer::apply(app, &payload.data, decision, &paired.peer_name).map(Received::Applied),
        }),
        Err(e) => Err(e),
    };

    match outcome {
        Ok(Received::Saved(saved)) => {
            let _ = paired
                .channel
                .send(&Message::Done {
                    applied: true,
                    message: saved.message.clone(),
                })
                .await;
            emit(
                app,
                ShareEvent::Saved {
                    offer_id,
                    from_name: paired.peer_name,
                    message: saved.message,
                    path: saved.path,
                },
            );
            Ok(())
        }
        Ok(Received::Applied(applied)) => {
            let _ = paired
                .channel
                .send(&Message::Done {
                    applied: true,
                    message: applied.message.clone(),
                })
                .await;
            emit(
                app,
                ShareEvent::Applied {
                    offer_id,
                    from_name: paired.peer_name,
                    message: applied.message,
                    backup_path: applied.backup_path,
                },
            );
            Ok(())
        }
        Err(reason) => {
            let _ = paired
                .channel
                .send(&Message::Done {
                    applied: false,
                    message: reason.clone(),
                })
                .await;
            emit(
                app,
                ShareEvent::TransferFailed {
                    offer_id,
                    from_name: paired.peer_name,
                    reason: reason.clone(),
                },
            );
            Err(HandshakeError::Other(reason))
        }
    }
}

async fn receive_payload(channel: &mut protocol::SecureChannel) -> Result<Vec<u8>, String> {
    let (total_bytes, chunk_count, hash) = match timeout(TRANSFER_TIMEOUT, channel.recv()).await {
        Ok(Ok(Message::PayloadHeader {
            total_bytes,
            chunk_count,
            hash,
        })) => (total_bytes, chunk_count, hash),
        _ => return Err("Expected the data header".to_string()),
    };
    if total_bytes > MAX_PAYLOAD_BYTES {
        return Err("The data is too large to receive".to_string());
    }

    let mut bytes = Vec::with_capacity(total_bytes as usize);
    for _ in 0..chunk_count {
        let chunk = timeout(TRANSFER_TIMEOUT, channel.recv_bytes())
            .await
            .map_err(|_| "The transfer stalled".to_string())??;
        bytes.extend_from_slice(&chunk);
        if bytes.len() as u64 > total_bytes {
            return Err("Received more data than announced".to_string());
        }
    }

    if bytes.len() as u64 != total_bytes || blake3::hash(&bytes).to_hex().as_str() != hash {
        return Err("The data was corrupted in transit".to_string());
    }
    Ok(bytes)
}
