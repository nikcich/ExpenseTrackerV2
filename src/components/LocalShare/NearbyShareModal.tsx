import { useCallback, useEffect, useState } from "react";
import { Spinner } from "@chakra-ui/react";
import { FiChevronRight, FiDownload, FiMonitor, FiShare2 } from "react-icons/fi";
import { GenericModal } from "@/components/GenericModal/GenericModal";
import { ModalHeader } from "@/components/GenericModal/ModalHeader";
import { Overlay } from "@/store/OverlayStore";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type {
  ShareDecision,
  SharePeer,
  ShareReceiveInfo,
  ShareTransferSummary,
} from "@/services/ExpenseTrackerService";
import { toaster } from "@/components/ui/toaster";
import { describeSummary, formatCode } from "./format";
import { shareToastId } from "./ShareNotifications";
import styles from "./LocalShare.module.scss";

const SLOW_SEARCH_MS = 10000;

type PendingOffer = {
  offerId: string;
  fromName: string;
  summary: ShareTransferSummary;
  profileName: string;
};

type Visibility =
  | { kind: "starting" }
  | { kind: "visible"; info: ShareReceiveInfo }
  | { kind: "off"; reason: string };

type SendStatus =
  | { kind: "idle" }
  | { kind: "busy"; action: "send" | "test" }
  | { kind: "done"; text: string; tone: "success" | "error" | "muted" };

export const NearbyShareModal = () => (
  <GenericModal overlay={Overlay.NearbyShareModal}>
    <NearbyShareContent />
  </GenericModal>
);

const NearbyShareContent = () => {
  const service = useExpenseTrackerService();
  const [visibility, setVisibility] = useState<Visibility>({ kind: "starting" });
  const [scanError, setScanError] = useState<string | null>(null);
  const [peers, setPeers] = useState<SharePeer[]>([]);
  const [slowSearch, setSlowSearch] = useState(false);
  const [offers, setOffers] = useState<PendingOffer[]>([]);

  const startVisibility = useCallback(async () => {
    setVisibility({ kind: "starting" });
    const res = await service.startShareReceiving();
    setVisibility(
      res.status >= 400 || !res.message
        ? { kind: "off", reason: res.header }
        : { kind: "visible", info: res.message },
    );
  }, [service]);

  useEffect(() => {
    let cancelled = false;
    service.startShareReceiving().then((res) => {
      if (cancelled) return;
      setVisibility(
        res.status >= 400 || !res.message
          ? { kind: "off", reason: res.header }
          : { kind: "visible", info: res.message },
      );
    });
    service.startShareDiscovery().then((res) => {
      if (!cancelled && res.status >= 400) setScanError(res.header);
    });
    const slowTimer = setTimeout(() => setSlowSearch(true), SLOW_SEARCH_MS);
    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      service.stopShareReceiving();
      service.stopShareDiscovery();
    };
  }, [service]);

  useEffect(
    () =>
      service.onShareEvent((event) => {
        switch (event.type) {
          case "peerFound":
            setPeers((prev) => [...prev.filter((p) => p.id !== event.peer.id), event.peer]);
            break;
          case "peerLost":
            setPeers((prev) => prev.filter((p) => p.id !== event.id));
            break;
          case "offer":
            setOffers((prev) => [
              ...prev,
              { offerId: event.offerId, fromName: event.fromName, summary: event.summary, profileName: event.profileName },
            ]);
            break;
          case "offerExpired":
            setOffers((prev) => prev.filter((o) => o.offerId !== event.offerId));
            break;
          case "receiveStopped":
            setVisibility({ kind: "off", reason: event.reason });
            break;
        }
      }),
    [service],
  );

  const respond = useCallback(
    async (offer: PendingOffer, decision: ShareDecision) => {
      setOffers((prev) => prev.filter((o) => o.offerId !== offer.offerId));
      const res = await service.respondShareOffer(offer.offerId, decision);
      if (res.status >= 400) {
        toaster.create({ title: "Couldn't respond", description: res.header, type: "error" });
      } else if (decision !== "decline") {
        toaster.create({
          id: shareToastId(offer.offerId),
          title: decision === "save" ? `Saving data from ${offer.fromName}…` : `Receiving data from ${offer.fromName}…`,
          type: "loading",
        });
      }
    },
    [service],
  );

  return (
    <div className={styles.modal}>
      <ModalHeader
        icon={<FiShare2 />}
        title="Nearby Share"
        description="Open Nearby Share on both devices. They need to be on the same Wi-Fi."
      />

      {offers.map((offer) => (
        <IncomingOffer key={offer.offerId} offer={offer} onRespond={respond} />
      ))}

      <section className={styles.block}>
        <span className={styles.blockLabel}>This device</span>
        <ThisDevice visibility={visibility} onRetry={startVisibility} />
      </section>

      <section className={styles.block}>
        <span className={styles.blockLabel}>Nearby devices</span>
        {scanError ? (
          <span className={styles.errorText}>{scanError}</span>
        ) : (
          <NearbyDevices peers={peers} slowSearch={slowSearch} />
        )}
      </section>

      <span className={styles.footnote}>
        The other device chooses whether to merge your data with theirs or replace theirs. Settings and layout
        never leave this device.
      </span>
    </div>
  );
};

const ThisDevice = ({ visibility, onRetry }: { visibility: Visibility; onRetry: () => void }) => {
  if (visibility.kind === "starting") {
    return (
      <span className={styles.hint}>
        <Spinner size="xs" /> Becoming visible…
      </span>
    );
  }
  if (visibility.kind === "off") {
    return (
      <div className={styles.deviceOff}>
        <span className={styles.errorText}>{visibility.reason}</span>
        <button className={styles.btn} onClick={onRetry}>
          Make visible again
        </button>
      </div>
    );
  }
  return (
    <div className={styles.thisDevice}>
      <div className={styles.thisDeviceName}>
        <span className={styles.liveDot} aria-hidden />
        <span>
          Visible as <strong>{visibility.info.deviceName}</strong>
        </span>
      </div>
      <div className={styles.codeBox}>
        <span className={styles.code}>{formatCode(visibility.info.code)}</span>
        <span className={styles.hint}>To send to this device, enter this code on the other one</span>
      </div>
    </div>
  );
};

const NearbyDevices = ({ peers, slowSearch }: { peers: SharePeer[]; slowSearch: boolean }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = peers.find((p) => p.id === selectedId) ?? null;

  if (peers.length === 0) {
    return (
      <div className={styles.searching}>
        <span className={styles.hint}>
          <Spinner size="xs" /> Looking for devices…
        </span>
        {slowSearch && (
          <ul className={styles.tips}>
            <li>Open Nearby Share on the other device</li>
            <li>Use the same Wi-Fi on both (guest and work networks often block this)</li>
            <li>If your computer asked about local network access, allow it</li>
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className={styles.peerList}>
      {peers.map((peer) =>
        peer.id === selected?.id ? (
          <SendToPeer key={peer.id} peer={peer} onCollapse={() => setSelectedId(null)} />
        ) : (
          <button key={peer.id} className={styles.peer} onClick={() => setSelectedId(peer.id)}>
            <FiMonitor />
            <span className={styles.peerName}>{peer.name}</span>
            <FiChevronRight className={styles.peerChevron} />
          </button>
        ),
      )}
    </div>
  );
};

const SendToPeer = ({ peer, onCollapse }: { peer: SharePeer; onCollapse: () => void }) => {
  const service = useExpenseTrackerService();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<SendStatus>({ kind: "idle" });
  const ready = /^\d{6}$/.test(code) && status.kind !== "busy";

  const run = useCallback(
    async (action: "send" | "test") => {
      setStatus({ kind: "busy", action });
      const res =
        action === "test" ? await service.testShareConnection(peer, code) : await service.sendShareData(peer, code);
      if (res.status >= 400 || !res.message) {
        setStatus({ kind: "done", text: res.header, tone: "error" });
      } else {
        setStatus({ kind: "done", text: res.message.message, tone: res.message.accepted ? "success" : "muted" });
      }
    },
    [service, peer, code],
  );

  return (
    <div className={styles.peerExpanded}>
      <button className={styles.peerHeader} onClick={onCollapse} aria-expanded>
        <FiMonitor />
        <span className={styles.peerName}>{peer.name}</span>
        <FiChevronRight className={`${styles.peerChevron} ${styles.peerChevronOpen}`} />
      </button>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Code shown on {peer.name}</span>
        <input
          className={styles.codeInput}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      </label>
      <div className={styles.actions}>
        <button className={styles.btn} disabled={!ready} onClick={() => run("test")}>
          {status.kind === "busy" && status.action === "test" ? "Testing…" : "Test connection"}
        </button>
        <button className={styles.primaryBtn} disabled={!ready} onClick={() => run("send")}>
          {status.kind === "busy" && status.action === "send" ? "Waiting for them to accept…" : "Send my data"}
        </button>
      </div>
      {status.kind === "done" && <span className={`${styles.status} ${styles[status.tone]}`}>{status.text}</span>}
    </div>
  );
};

const IncomingOffer = ({
  offer,
  onRespond,
}: {
  offer: PendingOffer;
  onRespond: (offer: PendingOffer, decision: ShareDecision) => void;
}) => {
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const into = offer.profileName || "this device";

  return (
    <div className={styles.offer} role="alertdialog" aria-label={`Incoming data from ${offer.fromName}`}>
      <div className={styles.offerHeader}>
        <FiDownload />
        <span className={styles.offerTitle}>{offer.fromName} wants to send you their data</span>
      </div>
      <span className={styles.offerSummary}>
        {describeSummary(offer.summary)}
        {offer.profileName ? ` · goes into ${offer.profileName}` : ""}
      </span>
      <span className={styles.hint}>
        {confirmingReplace
          ? `This deletes all data in ${into} and uses theirs instead. A backup is kept so you can undo.`
          : `Merge adds what ${into} doesn't have yet. Replace swaps all of ${into}'s data for theirs. Save as file keeps a copy in Downloads and changes nothing here.`}
      </span>
      <div className={styles.actions}>
        <button className={styles.btn} onClick={() => onRespond(offer, "decline")}>
          Decline
        </button>
        <span className={styles.spacer} />
        {confirmingReplace ? (
          <>
            <button className={styles.btn} onClick={() => setConfirmingReplace(false)}>
              Cancel
            </button>
            <button className={styles.dangerBtn} onClick={() => onRespond(offer, "replace")}>
              Yes, replace all my data
            </button>
          </>
        ) : (
          <>
            <button className={styles.btn} onClick={() => onRespond(offer, "save")}>
              Save as file
            </button>
            <button className={styles.btn} onClick={() => setConfirmingReplace(true)}>
              Replace all
            </button>
            <button className={styles.primaryBtn} onClick={() => onRespond(offer, "merge")}>
              Merge
            </button>
          </>
        )}
      </div>
    </div>
  );
};
