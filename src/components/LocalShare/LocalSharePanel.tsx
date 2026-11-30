import { useCallback, useEffect, useRef, useState } from "react";
import { SegmentGroup, Spinner } from "@chakra-ui/react";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { SharePeer, ShareReceiveInfo } from "@/services/ExpenseTrackerService";
import styles from "./LocalShare.module.scss";

type ShareMode = "RECEIVE" | "SEND";

type SendStatus =
  | { kind: "idle" }
  | { kind: "busy"; action: "send" | "test" }
  | { kind: "done"; text: string; tone: "success" | "error" | "muted" };

export const LocalSharePanel = () => {
  const service = useExpenseTrackerService();
  const [mode, setMode] = useState<ShareMode>("RECEIVE");
  const [receiveInfo, setReceiveInfo] = useState<ShareReceiveInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [peers, setPeers] = useState<SharePeer[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [code, setCode] = useState("");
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
  const canSend = selectedPeer !== null && /^\d{6}$/.test(code.trim()) && sendStatus.kind !== "busy";

  const testConnection = useCallback(async () => {
    if (!selectedPeer) return;
    setSendStatus({ kind: "busy", action: "test" });
    const res = await service.testShareConnection(selectedPeer, code);
    setSendStatus(
      res.status >= 400 || !res.message
        ? { kind: "done", text: res.header, tone: "error" }
        : { kind: "done", text: res.message.message, tone: "success" },
    );
  }, [service, selectedPeer, code]);

  const send = useCallback(async () => {
    if (!selectedPeer) return;
    setSendStatus({ kind: "busy", action: "send" });
    const res = await service.sendShareData(selectedPeer, code);
    if (res.status >= 400 || !res.message) {
      setSendStatus({ kind: "done", text: res.header, tone: "error" });
    } else {
      setSendStatus({
        kind: "done",
        text: res.message.message,
        tone: res.message.accepted ? "success" : "muted",
      });
    }
  }, [service, selectedPeer, code]);

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>Nearby Share</span>
        <SegmentGroup.Root size="sm" value={mode} onValueChange={(e) => setMode(e.value as ShareMode)}>
          <SegmentGroup.Indicator />
          <SegmentGroup.Items items={[{ value: "RECEIVE", label: "Receive" }, { value: "SEND", label: "Send" }]} />
        </SegmentGroup.Root>
      </div>
      <span className={styles.hint}>
        Send all your data to another device on the same network, paired with a one-time code. The other
        device chooses to merge it with theirs or replace theirs. Settings and layout stay on each device.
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
              <button className={styles.btn} disabled={!canSend} onClick={testConnection}>
                {sendStatus.kind === "busy" && sendStatus.action === "test" ? "Testing…" : "Test connection"}
              </button>
              <button className={styles.primaryBtn} disabled={!canSend} onClick={send}>
                {sendStatus.kind === "busy" && sendStatus.action === "send"
                  ? "Waiting for the other device…"
                  : "Send my data"}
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
