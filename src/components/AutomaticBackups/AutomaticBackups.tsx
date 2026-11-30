import { useCallback, useEffect, useState } from "react";
import { FiRotateCcw } from "react-icons/fi";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { ShareBackup } from "@/services/ExpenseTrackerService";
import { toaster } from "@/components/ui/toaster";
import { countLabel, describeBackup, formatBackupTime } from "@/components/LocalShare/format";
import styles from "./AutomaticBackups.module.scss";

const CONFIRM_MS = 3000;

export const AutomaticBackups = () => {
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

  if (backups.length === 0) return null;

  return (
    <div className={styles.backups}>
      <span className={styles.label}>Automatic backups</span>
      <span className={styles.hint}>
        Made before anything replaces your data: receiving from another device, importing a backup file, or
        restoring. The last 5 are kept.
      </span>
      {backups.map((backup) => (
        <div key={backup.path} className={styles.row}>
          <div className={styles.text}>
            <span>{describeBackup(backup)}</span>
            <span className={styles.meta}>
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
  );
};
