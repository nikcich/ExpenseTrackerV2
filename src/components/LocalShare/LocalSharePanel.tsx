import { useCallback, useEffect, useRef, useState } from "react";
import { SegmentGroup, Spinner } from "@chakra-ui/react";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { SharePeer, ShareReceiveInfo } from "@/services/ExpenseTrackerService";
import styles from "./LocalShare.module.scss";

type ShareMode = "RECEIVE" | "SEND";

type SendStatus =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; text: string; tone: "success" | "error" | "muted" };

export const LocalSharePanel = () => {
  const service = useExpenseTrackerService();
  const [mode, setMode] = useState<ShareMode>("RECEIVE");
  const [receiveInfo, setReceiveInfo] = useState<ShareReceiveInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [peers, setPeers] = useState<SharePeer[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("Hello from the other device 👋");
  const [sendStatus, setSendStatus] = useState<SendStatus>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef({ receiving: false, scanning: false });

  useEffect(() => {
    activeRef.current = { receiving: receiveInfo !== null, scanning };
  }, [receiveInfo, scanning]);

  useEffect(
    () =>
      service.onShareEvent((event) => {
        if (event.type === "peerFound") {
          setPeers((prev) => [...prev.filter((p) => p.id !== event.peer.id), event.peer]);
        } else if (event.type === "peerLost") {
          setPeers((prev) => prev.filter((p) => p.id !== event.id));
        } else if (event.type === "receiveStopped") {
          setReceiveInfo(null);
        }
      }),
    [service],
  );

  useEffect(
    () => () => {
      if (activeRef.current.receiving) service.stopShareReceiving();
      if (activeRef.current.scanning) service.stopShareDiscovery();
    },
    [service],
  );

  const toggleReceiving = useCallback(async () => {
    setError(null);
    if (receiveInfo) {
      await service.stopShareReceiving();
      setReceiveInfo(null);
      return;
    }
    const res = await service.startShareReceiving();
    if (res.status >= 400 || !res.message) setError(res.header);
    else setReceiveInfo(res.message);
  }, [service, receiveInfo]);

  const toggleScanning = useCallback(async () => {
    setError(null);
    if (scanning) {
      await service.stopShareDiscovery();
      setScanning(false);
      return;
    }
    setPeers([]);
    setSelectedPeerId(null);
    const res = await service.startShareDiscovery();
    if (res.status >= 400) setError(res.header);
    else setScanning(true);
  }, [service, scanning]);

  const selectedPeer = peers.find((p) => p.id === selectedPeerId) ?? null;
  const canSend = selectedPeer !== null && /^\d{6}$/.test(code.trim()) && sendStatus.kind !== "sending";

  const send = useCallback(async () => {
    if (!selectedPeer) return;
    setSendStatus({ kind: "sending" });
    const res = await service.sendShareTest(selectedPeer, code, message);
    if (res.status >= 400 || !res.message) {
      setSendStatus({ kind: "done", text: res.header, tone: "error" });
    } else if (res.message.accepted) {
      setSendStatus({ kind: "done", text: `${selectedPeer.name} accepted the message`, tone: "success" });
    } else {
      setSendStatus({ kind: "done", text: `${selectedPeer.name} declined`, tone: "muted" });
    }
  }, [service, selectedPeer, code, message]);

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>Nearby Share (proof of concept)</span>
        <SegmentGroup.Root size="sm" value={mode} onValueChange={(e) => setMode(e.value as ShareMode)}>
          <SegmentGroup.Indicator />
          <SegmentGroup.Items items={[{ value: "RECEIVE", label: "Receive" }, { value: "SEND", label: "Send" }]} />
        </SegmentGroup.Root>
      </div>
      <span className={styles.hint}>
        Pair two devices on the same network with a one-time code, then send an encrypted test message.
      </span>

      {mode === "RECEIVE" ? (
        <div className={styles.body}>
          <button className={receiveInfo ? styles.btn : styles.primaryBtn} onClick={toggleReceiving}>
            {receiveInfo ? "Stop receiving" : "Start receiving"}
          </button>
          {receiveInfo && (
            <div className={styles.codeBlock}>
              <span className={styles.fieldLabel}>Pairing code</span>
              <span className={styles.code}>
                {receiveInfo.code.slice(0, 3)} {receiveInfo.code.slice(3)}
              </span>
              <span className={styles.hint}>
                Visible as <strong>{receiveInfo.deviceName}</strong>. Enter this code on the sending device.
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className={styles.body}>
          <button className={scanning ? styles.btn : styles.primaryBtn} onClick={toggleScanning}>
            {scanning ? "Stop scanning" : "Find nearby devices"}
          </button>
          {scanning && (
            <div className={styles.peerList}>
              {peers.length === 0 ? (
                <span className={styles.hint}>
                  <Spinner size="xs" /> Looking for devices in Receive mode…
                </span>
              ) : (
                peers.map((peer) => (
                  <button
                    key={peer.id}
                    className={`${styles.peer} ${peer.id === selectedPeerId ? styles.peerSelected : ""}`}
                    onClick={() => setSelectedPeerId(peer.id)}
                  >
                    <span>{peer.name}</span>
                    <span className={styles.peerAddress}>{peer.addresses[0]}</span>
                  </button>
                ))
              )}
            </div>
          )}
          {selectedPeer && (
            <div className={styles.sendForm}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Code shown on {selectedPeer.name}</span>
                <input
                  className={styles.fieldInput}
                  inputMode="numeric"
                  maxLength={7}
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Test message</span>
                <input className={styles.fieldInput} value={message} onChange={(e) => setMessage(e.target.value)} />
              </label>
              <button className={styles.primaryBtn} disabled={!canSend} onClick={send}>
                {sendStatus.kind === "sending" ? "Waiting for the other device…" : "Send"}
              </button>
            </div>
          )}
          {sendStatus.kind === "done" && (
            <span className={`${styles.status} ${styles[sendStatus.tone]}`}>{sendStatus.text}</span>
          )}
        </div>
      )}

      {error && <span className={`${styles.status} ${styles.error}`}>{error}</span>}
    </div>
  );
};
