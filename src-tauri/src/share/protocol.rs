use chacha20poly1305::aead::{Aead, AeadCore, KeyInit, OsRng};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use spake2::{Ed25519Group, Identity, Password, Spake2};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

pub const SERVICE_TYPE: &str = "_exptracker._tcp.local.";
pub const PROTOCOL_VERSION: u32 = 1;

const MAX_FRAME_BYTES: u32 = 1 << 20;
const NONCE_LEN: usize = 24;
const ID_SENDER: &[u8] = b"expense-tracker/sender";
const ID_RECEIVER: &[u8] = b"expense-tracker/receiver";
const KEY_CONTEXT: &str = "expense-tracker local-share v1 session key";
const CONFIRM_SENDER: &[u8] = b"confirm/sender";
const CONFIRM_RECEIVER: &[u8] = b"confirm/receiver";

#[derive(Serialize, Deserialize)]
struct Hello {
    version: u32,
    name: String,
    spake: Vec<u8>,
}

#[derive(Serialize, Deserialize)]
struct Confirm {
    ok: bool,
    mac: Option<Vec<u8>>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TransferSummary {
    pub expenses: usize,
    pub other_records: usize,
    pub first_date: Option<String>,
    pub last_date: Option<String>,
    pub bytes: u64,
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Message {
    Offer { summary: TransferSummary },
    Decision { accepted: bool },
    #[serde(rename_all = "camelCase")]
    PayloadHeader { total_bytes: u64, chunk_count: u32, hash: String },
    Done { applied: bool, message: String },
    Ping,
    Pong,
}

#[derive(Debug)]
pub enum HandshakeError {
    WrongCode,
    Other(String),
}

impl From<std::io::Error> for HandshakeError {
    fn from(e: std::io::Error) -> Self {
        HandshakeError::Other(e.to_string())
    }
}

impl std::fmt::Display for HandshakeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            HandshakeError::WrongCode => write!(f, "Wrong pairing code"),
            HandshakeError::Other(e) => write!(f, "{e}"),
        }
    }
}

pub struct SecureChannel {
    stream: TcpStream,
    cipher: XChaCha20Poly1305,
}

impl SecureChannel {
    pub async fn send(&mut self, msg: &Message) -> Result<(), String> {
        let plaintext = serde_json::to_vec(msg).map_err(|e| e.to_string())?;
        self.send_bytes(&plaintext).await
    }

    pub async fn recv(&mut self) -> Result<Message, String> {
        let plaintext = self.recv_bytes().await?;
        serde_json::from_slice(&plaintext).map_err(|e| e.to_string())
    }

    pub async fn send_bytes(&mut self, plaintext: &[u8]) -> Result<(), String> {
        let nonce = XChaCha20Poly1305::generate_nonce(&mut OsRng);
        let ciphertext = self
            .cipher
            .encrypt(&nonce, plaintext)
            .map_err(|_| "Encryption failed".to_string())?;
        let mut frame = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        frame.extend_from_slice(&nonce);
        frame.extend_from_slice(&ciphertext);
        write_frame(&mut self.stream, &frame)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn recv_bytes(&mut self) -> Result<Vec<u8>, String> {
        let frame = read_frame(&mut self.stream)
            .await
            .map_err(|e| e.to_string())?;
        if frame.len() < NONCE_LEN {
            return Err("Malformed frame".to_string());
        }
        let (nonce, ciphertext) = frame.split_at(NONCE_LEN);
        self.cipher
            .decrypt(XNonce::from_slice(nonce), ciphertext)
            .map_err(|_| "Could not decrypt message".to_string())
    }
}

pub struct Paired {
    pub channel: SecureChannel,
    pub peer_name: String,
}

pub async fn pair_as_sender(
    mut stream: TcpStream,
    code: &str,
    my_name: &str,
) -> Result<Paired, HandshakeError> {
    let (spake, outbound) = Spake2::<Ed25519Group>::start_a(
        &Password::new(code.as_bytes()),
        &Identity::new(ID_SENDER),
        &Identity::new(ID_RECEIVER),
    );
    write_json(
        &mut stream,
        &Hello {
            version: PROTOCOL_VERSION,
            name: my_name.to_string(),
            spake: outbound,
        },
    )
    .await?;

    let reply: Hello = read_json(&mut stream).await?;
    check_version(reply.version)?;
    let key = derive_key(
        &spake
            .finish(&reply.spake)
            .map_err(|e| HandshakeError::Other(format!("{e:?}")))?,
    );

    write_json(
        &mut stream,
        &Confirm {
            ok: true,
            mac: Some(confirm_mac(&key, CONFIRM_SENDER)),
        },
    )
    .await?;

    let confirm: Confirm = read_json(&mut stream).await?;
    match confirm.mac {
        Some(mac) if confirm.ok && mac == confirm_mac(&key, CONFIRM_RECEIVER) => Ok(Paired {
            channel: secure(stream, &key),
            peer_name: reply.name,
        }),
        _ => Err(HandshakeError::WrongCode),
    }
}

pub async fn pair_as_receiver(
    mut stream: TcpStream,
    code: &str,
    my_name: &str,
) -> Result<Paired, HandshakeError> {
    let hello: Hello = read_json(&mut stream).await?;
    check_version(hello.version)?;

    let (spake, outbound) = Spake2::<Ed25519Group>::start_b(
        &Password::new(code.as_bytes()),
        &Identity::new(ID_SENDER),
        &Identity::new(ID_RECEIVER),
    );
    write_json(
        &mut stream,
        &Hello {
            version: PROTOCOL_VERSION,
            name: my_name.to_string(),
            spake: outbound,
        },
    )
    .await?;
    let key = derive_key(
        &spake
            .finish(&hello.spake)
            .map_err(|e| HandshakeError::Other(format!("{e:?}")))?,
    );

    let confirm: Confirm = read_json(&mut stream).await?;
    let sender_ok = matches!(&confirm.mac, Some(mac) if confirm.ok && *mac == confirm_mac(&key, CONFIRM_SENDER));
    if !sender_ok {
        let _ = write_json(&mut stream, &Confirm { ok: false, mac: None }).await;
        return Err(HandshakeError::WrongCode);
    }

    write_json(
        &mut stream,
        &Confirm {
            ok: true,
            mac: Some(confirm_mac(&key, CONFIRM_RECEIVER)),
        },
    )
    .await?;

    Ok(Paired {
        channel: secure(stream, &key),
        peer_name: hello.name,
    })
}

fn check_version(version: u32) -> Result<(), HandshakeError> {
    if version == PROTOCOL_VERSION {
        Ok(())
    } else {
        Err(HandshakeError::Other(format!(
            "Incompatible app version (protocol {version}, expected {PROTOCOL_VERSION})"
        )))
    }
}

fn derive_key(shared: &[u8]) -> [u8; 32] {
    blake3::derive_key(KEY_CONTEXT, shared)
}

fn confirm_mac(key: &[u8; 32], label: &[u8]) -> Vec<u8> {
    blake3::keyed_hash(key, label).as_bytes().to_vec()
}

fn secure(stream: TcpStream, key: &[u8; 32]) -> SecureChannel {
    SecureChannel {
        stream,
        cipher: XChaCha20Poly1305::new(key.into()),
    }
}

async fn write_frame(stream: &mut TcpStream, bytes: &[u8]) -> std::io::Result<()> {
    let len = u32::try_from(bytes.len())
        .ok()
        .filter(|l| *l <= MAX_FRAME_BYTES)
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "Frame too large"))?;
    stream.write_all(&len.to_be_bytes()).await?;
    stream.write_all(bytes).await?;
    stream.flush().await
}

async fn read_frame(stream: &mut TcpStream) -> std::io::Result<Vec<u8>> {
    let mut len_buf = [0u8; 4];
    stream.read_exact(&mut len_buf).await?;
    let len = u32::from_be_bytes(len_buf);
    if len > MAX_FRAME_BYTES {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "Frame too large",
        ));
    }
    let mut buf = vec![0u8; len as usize];
    stream.read_exact(&mut buf).await?;
    Ok(buf)
}

async fn write_json<T: Serialize>(stream: &mut TcpStream, value: &T) -> Result<(), HandshakeError> {
    let bytes = serde_json::to_vec(value).map_err(|e| HandshakeError::Other(e.to_string()))?;
    write_frame(stream, &bytes).await?;
    Ok(())
}

async fn read_json<T: DeserializeOwned>(stream: &mut TcpStream) -> Result<T, HandshakeError> {
    let bytes = read_frame(stream).await?;
    serde_json::from_slice(&bytes).map_err(|e| HandshakeError::Other(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    async fn run_pair(
        sender_code: &'static str,
        receiver_code: &'static str,
    ) -> (Result<Paired, HandshakeError>, Result<Paired, HandshakeError>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let receiver = tokio::spawn(async move {
            let (stream, _) = listener.accept().await.unwrap();
            pair_as_receiver(stream, receiver_code, "receiver").await
        });
        let stream = TcpStream::connect(addr).await.unwrap();
        let sender = pair_as_sender(stream, sender_code, "sender").await;
        (sender, receiver.await.unwrap())
    }

    #[tokio::test]
    async fn matching_codes_pair_and_exchange_messages() {
        let (sender, receiver) = run_pair("123456", "123456").await;
        let mut sender = sender.unwrap();
        let mut receiver = receiver.unwrap();
        assert_eq!(sender.peer_name, "receiver");
        assert_eq!(receiver.peer_name, "sender");

        sender
            .channel
            .send(&Message::Done {
                applied: true,
                message: "hello".into(),
            })
            .await
            .unwrap();
        match receiver.channel.recv().await.unwrap() {
            Message::Done { message, .. } => assert_eq!(message, "hello"),
            other => panic!("unexpected {other:?}"),
        }

        let big = vec![7u8; 300_000];
        receiver.channel.send_bytes(&big).await.unwrap();
        assert_eq!(sender.channel.recv_bytes().await.unwrap(), big);
    }

    #[tokio::test]
    async fn mismatched_codes_are_rejected_on_both_sides() {
        let (sender, receiver) = run_pair("123456", "654321").await;
        assert!(matches!(sender, Err(HandshakeError::WrongCode)));
        assert!(matches!(receiver, Err(HandshakeError::WrongCode)));
    }
}
