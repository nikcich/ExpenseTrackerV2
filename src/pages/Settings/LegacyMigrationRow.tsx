import { useEffect, useState } from "react";
import { Button } from "@chakra-ui/react";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import type { LegacyDataState } from "@/services/ExpenseTrackerService";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { toaster } from "@/components/ui/toaster";
import { Group, Row } from "./SettingsParts";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function LegacyMigrationRow() {
  const service = useExpenseTrackerService();
  const [state, setState] = useState<LegacyDataState | null>(null);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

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

  if (!state) return null;

  const removeOldCopy = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setRemoving(true);
    try {
      const res = await service.removeLegacyData();
      if (res.status >= 400) {
        toaster.create({ title: "Couldn't remove the old copy", description: res.header, type: "error" });
        return;
      }
      toaster.create({
        title: "Old copy removed",
        description: res.message ? `An archive was saved at ${res.message.archivePath}` : undefined,
        type: "success",
        duration: 12000,
      });
    } finally {
      setRemoving(false);
      setConfirmRemove(false);
    }
  };

  if (!state.present) {
    return (
      <Group title="Data from a previous version">
        <Row
          label="Nothing to migrate"
          description={
            state.migrated?.legacyRemoved
              ? `Migrated into ${state.migrated.profileName} on ${new Date(state.migrated.at).toLocaleDateString()}. The old copy was removed.`
              : "No data in the old format was found."
          }
        />
      </Group>
    );
  }

  const summary = state.summary;
  const migrated = state.migrated;
  return (
    <Group
      title="Data from a previous version"
      footer="Migrating copies your old data into a profile and leaves the original untouched. Running it again is safe: nothing gets duplicated."
    >
      <Row
        label={migrated ? `Migrated into ${migrated.profileName}` : "Found data from a previous version"}
        description={
          summary
            ? `${plural(summary.expenses, "transaction", "transactions")}${
                summary.otherRecords ? ` and ${plural(summary.otherRecords, "other record", "other records")}` : ""
              }${migrated ? ` · migrated ${new Date(migrated.at).toLocaleDateString()}` : ""}`
            : undefined
        }
      >
        <Button size="xs" variant={migrated ? "outline" : "solid"} colorPalette={migrated ? undefined : "blue"} onClick={() => enableOverlay(Overlay.MigrateDataModal)}>
          {migrated ? "Migrate again…" : "Review and migrate…"}
        </Button>
      </Row>
      {migrated && (
        <Row label="Remove the old copy" description="Frees the space once you've checked everything. An archive file is saved first.">
          <Button
            size="xs"
            variant={confirmRemove ? "solid" : "outline"}
            colorPalette="red"
            loading={removing}
            onClick={removeOldCopy}
            onBlur={() => setConfirmRemove(false)}
          >
            {confirmRemove ? "Remove it?" : "Remove…"}
          </Button>
        </Row>
      )}
    </Group>
  );
}
