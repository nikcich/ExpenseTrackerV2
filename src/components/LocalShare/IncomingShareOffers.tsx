import { useCallback, useEffect, useState } from "react";
import { FiDownload } from "react-icons/fi";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import { toaster } from "@/components/ui/toaster";
import styles from "./LocalShare.module.scss";

type PendingOffer = {
  offerId: string;
  fromName: string;
  description: string;
};

export const IncomingShareOffers = () => {
  const service = useExpenseTrackerService();
  const [offers, setOffers] = useState<PendingOffer[]>([]);

  useEffect(
    () =>
      service.onShareEvent((event) => {
        switch (event.type) {
          case "offer":
            setOffers((prev) => [
              ...prev,
              { offerId: event.offerId, fromName: event.fromName, description: event.description },
            ]);
            break;
          case "offerExpired":
            setOffers((prev) => prev.filter((o) => o.offerId !== event.offerId));
            toaster.create({ title: "Share request expired", type: "info" });
            break;
          case "received":
            toaster.create({
              title: `Received from ${event.fromName}`,
              description: event.message,
              type: "success",
              duration: 8000,
            });
            break;
          case "receiveStopped":
            toaster.create({ title: "Nearby share stopped", description: event.reason, type: "warning" });
            break;
        }
      }),
    [service],
  );

  const respond = useCallback(
    async (offerId: string, accept: boolean) => {
      setOffers((prev) => prev.filter((o) => o.offerId !== offerId));
      const res = await service.respondShareOffer(offerId, accept);
      if (res.status >= 400) {
        toaster.create({ title: "Couldn't respond", description: res.header, type: "error" });
      }
    },
    [service],
  );

  if (offers.length === 0) return null;

  return (
    <div className={styles.offerStack}>
      {offers.map((offer) => (
        <div key={offer.offerId} className={styles.offerCard} role="alertdialog" aria-label="Incoming share">
          <div className={styles.offerHeader}>
            <FiDownload />
            <span className={styles.offerTitle}>{offer.fromName} wants to send you something</span>
          </div>
          <span className={styles.offerDescription}>{offer.description}</span>
          <div className={styles.offerActions}>
            <button className={styles.declineBtn} onClick={() => respond(offer.offerId, false)}>
              Decline
            </button>
            <button className={styles.acceptBtn} onClick={() => respond(offer.offerId, true)}>
              Accept
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
