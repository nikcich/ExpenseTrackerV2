import { useEffect, useState } from "react";
import { FiX } from "react-icons/fi";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { LegacyDataState } from "@/services/ExpenseTrackerService";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import styles from "./LegacyDataBanner.module.scss";

const DISMISS_KEY = "expense-tracker:legacy-banner-dismissed";

const wasDismissed = () => {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
};

export function LegacyDataBanner() {
  const service = useExpenseTrackerService();
  const [state, setState] = useState<LegacyDataState | null>(null);
  const [dismissed, setDismissed] = useState(wasDismissed);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      service
        .getLegacyDataState()
        .then((res) => !cancelled && res.status < 400 && setState(res.message))
        .catch(() => {});
    void load();
    const unsubscribe = service.onStoreChanged((key) => key === "profiles" && void load());
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [service]);

  if (!state?.present || state.migrated || dismissed) return null;

  const count = state.summary?.expenses ?? 0;
  return (
    <div className={styles.banner} role="status">
      <span className={styles.text}>
        We found data from a previous version{count > 0 ? ` (${count.toLocaleString()} transactions)` : ""}. It won't show up here until you
        migrate it.
      </span>
      <button className={styles.action} onClick={() => enableOverlay(Overlay.MigrateDataModal)}>
        Review and migrate
      </button>
      <button
        className={styles.dismiss}
        aria-label="Dismiss for now"
        onClick={() => {
          try {
            window.sessionStorage.setItem(DISMISS_KEY, "1");
          } catch {
            /* storage can be unavailable */
          }
          setDismissed(true);
        }}
      >
        <FiX size={14} />
      </button>
    </div>
  );
}
