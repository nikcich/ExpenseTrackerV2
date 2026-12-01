import { useCallback, useEffect, useState } from "react";
import { Button } from "@chakra-ui/react";
import { GenericModal } from "@/components/GenericModal/GenericModal";
import { ModalHeader } from "@/components/GenericModal/ModalHeader";
import { closeAllOverlays, Overlay, useActiveOverlay } from "@/store/OverlayStore";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { LegacyDataState } from "@/services/ExpenseTrackerService";
import { refreshProfiles, setActiveProfile, useActiveProfile, useProfiles } from "@/store/ProfileStore";
import { toaster } from "@/components/ui/toaster";
import styles from "./MigrateDataModal.module.scss";

const NEW_PROFILE = "__new__";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const day = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;

export const MigrateDataModal = () => {
  const service = useExpenseTrackerService();
  const activeOverlay = useActiveOverlay();
  const profiles = useProfiles();
  const active = useActiveProfile();
  const [state, setState] = useState<LegacyDataState | null>(null);
  const [choice, setChoice] = useState("");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = activeOverlay === Overlay.MigrateDataModal;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setNewName("");
    service
      .getLegacyDataState()
      .then((res) => {
        if (cancelled || res.status >= 400 || !res.message) return;
        setState(res.message);
        setChoice(res.message.migrated?.profileId ?? active?.id ?? profiles[0]?.id ?? NEW_PROFILE);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, service]);

  const onClose = useCallback(() => {
    setError(null);
    closeAllOverlays();
  }, []);

  const creating = choice === NEW_PROFILE;
  const target = profiles.find((p) => p.id === choice);
  const canMigrate = !!state?.present && (creating ? newName.trim().length > 0 : !!target);

  const migrate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await service.migrateLegacyData(creating ? { newProfileName: newName.trim() } : { profileId: choice });
      if (res.status >= 400 || !res.message) {
        setError(res.header || "The migration failed. Nothing was changed.");
        return;
      }
      const result = res.message;
      await refreshProfiles(service);
      setActiveProfile(result.profileId);
      onClose();
      toaster.create({
        title: `Migrated into ${result.profileName}`,
        description: result.message,
        type: "success",
        duration: 15000,
        action: {
          label: "Undo",
          onClick: async () => {
            const scoped = service.withProfile?.(result.profileId) ?? service;
            const undo = await scoped.restoreShareBackup(result.backupPath);
            toaster.create(
              undo.status >= 400
                ? { title: "Couldn't undo", description: undo.header, type: "error" }
                : { title: `Restored ${result.profileName} to how it was`, type: "success" },
            );
          },
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const summary = state?.summary;
  const range = summary && day(summary.firstDate) && day(summary.lastDate) ? `${day(summary.firstDate)} – ${day(summary.lastDate)}` : null;

  return (
    <GenericModal overlay={Overlay.MigrateDataModal}>
      <ModalHeader
        title="Migrate data from a previous version"
        description="Copies your old data into a profile. The original stays where it is, and anything already in that profile is kept."
        onClose={onClose}
      />
      <div className={styles.body}>
        {!state && <p className={styles.note}>Looking for old data…</p>}
        {state && !state.present && <p className={styles.note}>No data in the old format was found.</p>}
        {state?.present && summary && (
          <p className={styles.summary}>
            Found <strong>{plural(summary.expenses, "transaction", "transactions")}</strong>
            {summary.otherRecords > 0 && <> and {plural(summary.otherRecords, "other record", "other records")}</>}
            {range && <> from {range}</>}.
          </p>
        )}

        {state?.present && (
          <>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Whose data is this?</span>
              <select className={styles.fieldInput} value={choice} onChange={(e) => setChoice(e.target.value)}>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value={NEW_PROFILE}>A new profile…</option>
              </select>
            </label>
            {creating && (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Name for the new profile</span>
                <input
                  className={styles.fieldInput}
                  autoFocus
                  value={newName}
                  maxLength={40}
                  placeholder="e.g. Dad"
                  onChange={(e) => setNewName(e.target.value)}
                />
              </label>
            )}
            <p className={styles.note}>
              {creating
                ? "Creates the profile and fills it with your old data."
                : `Merged into ${target?.name ?? "the profile"}: transactions already there are skipped and nothing is overwritten. A backup of ${target?.name ?? "it"} is saved first, so you can undo.`}
              {state.migrated && " You have migrated before, so running it again only adds what is missing."}
            </p>
          </>
        )}
        {error && <p className={styles.error}>{error}</p>}
      </div>
      <div className={styles.footer}>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button colorPalette="blue" loading={busy} disabled={!canMigrate} onClick={migrate}>
          Migrate data
        </Button>
      </div>
    </GenericModal>
  );
};
