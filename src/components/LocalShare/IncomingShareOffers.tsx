import { useCallback, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { FiDownload } from "react-icons/fi";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { ShareDecision, ShareTransferSummary } from "@/services/ExpenseTrackerService";
import { toaster } from "@/components/ui/toaster";
import styles from "./LocalShare.module.scss";

type PendingOffer = {
  offerId: string;
  fromName: string;
  summary: ShareTransferSummary;
};

const toastId = (offerId: string) => `share-${offerId}`;

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatMonth = (day: string): string => format(parseISO(day), "MMM yyyy");

const describeSummary = (s: ShareTransferSummary): string => {
  const parts = [`${s.expenses.toLocaleString()} ${s.expenses === 1 ? "expense" : "expenses"}`];
  if (s.otherRecords > 0) parts.push(`${s.otherRecords.toLocaleString()} other records`);
  if (s.firstDate && s.lastDate) parts.push(`${formatMonth(s.firstDate)} – ${formatMonth(s.lastDate)}`);
  parts.push(formatBytes(s.bytes));
  return parts.join(" · ");
};

export const IncomingShareOffers = () => {
  const service = useExpenseTrackerService();
  const [offers, setOffers] = useState<PendingOffer[]>([]);
  const [confirmingReplace, setConfirmingReplace] = useState<string | null>(null);

  const undo = useCallback(
    async (backupPath: string) => {
      const res = await service.restoreShareBackup(backupPath);
      toaster.create(
        res.status >= 400
          ? { title: "Couldn't restore", description: res.header, type: "error" }
          : { title: "Restored your previous data", type: "success" },
      );
    },
    [service],
  );

  useEffect(
    () =>
      service.onShareEvent((event) => {
        switch (event.type) {
          case "offer":
            setOffers((prev) => [
              ...prev,
              { offerId: event.offerId, fromName: event.fromName, summary: event.summary },
            ]);
            break;
          case "offerExpired":
            setOffers((prev) => prev.filter((o) => o.offerId !== event.offerId));
            toaster.create({ title: "Share request expired", type: "info" });
            break;
          case "applied":
            toaster.dismiss(toastId(event.offerId));
            toaster.create({
              title: `Data from ${event.fromName} applied`,
              description: event.message,
              type: "success",
              duration: 15000,
              action: { label: "Undo", onClick: () => undo(event.backupPath) },
            });
            break;
          case "transferFailed":
            toaster.dismiss(toastId(event.offerId));
            toaster.create({
              title: `Couldn't receive data from ${event.fromName}`,
              description: `${event.reason}. Your data was not changed.`,
              type: "error",
            });
            break;
          case "pinged":
            toaster.create({
              title: `Connection test from ${event.fromName}`,
              description: "Pairing worked. No data was sent.",
              type: "success",
            });
            break;
          case "receiveStopped":
            toaster.create({ title: "Nearby share stopped", description: event.reason, type: "warning" });
            break;
        }
      }),
    [service, undo],
  );

  const respond = useCallback(
    async (offer: PendingOffer, decision: ShareDecision) => {
      setOffers((prev) => prev.filter((o) => o.offerId !== offer.offerId));
      setConfirmingReplace(null);
      const res = await service.respondShareOffer(offer.offerId, decision);
      if (res.status >= 400) {
        toaster.create({ title: "Couldn't respond", description: res.header, type: "error" });
      } else if (decision !== "decline") {
        toaster.create({
          id: toastId(offer.offerId),
          title: `Receiving data from ${offer.fromName}…`,
          type: "loading",
        });
      }
    },
    [service],
  );

  if (offers.length === 0) return null;

  return (
    <div className={styles.offerStack}>
      {offers.map((offer) => {
        const confirming = confirmingReplace === offer.offerId;
        return (
          <div key={offer.offerId} className={styles.offerCard} role="alertdialog" aria-label="Incoming share">
            <div className={styles.offerHeader}>
              <FiDownload />
              <span className={styles.offerTitle}>{offer.fromName} wants to send you their data</span>
            </div>
            <span className={styles.offerDescription}>{describeSummary(offer.summary)}</span>
            <span className={styles.offerDescription}>
              {confirming
                ? "Replace deletes everything on this device and uses theirs instead. A backup is kept so you can undo."
                : "Merge adds what you don't have yet. Replace swaps all your data for theirs."}
            </span>
            <div className={styles.offerActions}>
              <button className={styles.declineBtn} onClick={() => respond(offer, "decline")}>
                Decline
              </button>
              {confirming ? (
                <>
                  <button className={styles.declineBtn} onClick={() => setConfirmingReplace(null)}>
                    Cancel
                  </button>
                  <button className={styles.dangerBtn} onClick={() => respond(offer, "replace")}>
                    Yes, replace all
                  </button>
                </>
              ) : (
                <>
                  <button className={styles.declineBtn} onClick={() => setConfirmingReplace(offer.offerId)}>
                    Replace all
                  </button>
                  <button className={styles.acceptBtn} onClick={() => respond(offer, "merge")}>
                    Merge
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
