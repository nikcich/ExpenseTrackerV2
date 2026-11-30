import { useCallback, useEffect, useState } from "react";
import { FiRotateCcw, FiShare2 } from "react-icons/fi";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { ShareBackup } from "@/services/ExpenseTrackerService";
import { toaster } from "@/components/ui/toaster";
import { countLabel, describeBackup, formatBackupTime } from "./format";
import styles from "./LocalShare.module.scss";

const CONFIRM_MS = 3000;

export const NearbyShareCard = () => {
  const service = useExpenseTrackerService();
  const [backups, setBackups] = useState<ShareBackup[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const refresh = useCallback(async () => {
    const res = await service.listShareBackups();
    if (res.status < 400 && res.message) setBackups(res.message);
  }, [service]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(
    () =>
      service.onShareEvent((event) => {
        if (event.type === "applied" || event.type === "backupsChanged") refresh();
      }),
    [service, refresh],
  );

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);

  const restore = useCallback(
    async (backup: ShareBackup) => {
      setConfirming(null);
      setRestoring(true);
      const res = await service.restoreShareBackup(backup.path);
      setRestoring(false);
      toaster.create(
        res.status >= 400
          ? { title: "Couldn't restore", description: res.header, type: "error" }
          : {
              title: "Data restored",
              description: `${describeBackup(backup)} · ${countLabel(backup.expenses, "expense", "expenses")}`,
              type: "success",
            },
      );
    },
    [service],
  );

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>Nearby Share</span>
        <button className={styles.primaryBtn} onClick={() => enableOverlay(Overlay.NearbyShareModal)}>
          <FiShare2 /> Open Nearby Share
        </button>
      </div>
      <span className={styles.hint}>
        Send your data to your other computer on the same Wi-Fi, or receive theirs. Pairing uses a one-time code
        and everything is encrypted. Your data is backed up automatically before anything you receive is applied.
      </span>

      {backups.length > 0 && (
        <div className={styles.backups}>
          <span className={styles.blockLabel}>Restore previous data</span>
          {backups.map((backup) => (
            <div key={backup.path} className={styles.backupRow}>
              <div className={styles.backupText}>
                <span>{describeBackup(backup)}</span>
                <span className={styles.backupMeta}>
                  {formatBackupTime(backup)} · {countLabel(backup.expenses, "expense", "expenses")}
                </span>
              </div>
              {confirming === backup.path ? (
                <button className={styles.dangerBtn} disabled={restoring} onClick={() => restore(backup)}>
                  Replace current data?
                </button>
              ) : (
                <button className={styles.btn} disabled={restoring} onClick={() => setConfirming(backup.path)}>
                  <FiRotateCcw /> Restore
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
