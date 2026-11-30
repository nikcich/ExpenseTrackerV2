import { getActiveService } from "@/services/ServiceProvider";
import { toaster } from "@/components/ui/toaster";
import { importAllData } from "./download";

const undoImport = async (backupPath: string): Promise<void> => {
  const res = await getActiveService()?.restoreShareBackup(backupPath);
  toaster.create(
    !res || res.status >= 400
      ? { title: "Couldn't restore", description: res?.header, type: "error" }
      : { title: "Restored your previous data", type: "success" },
  );
};

export async function importBackupWithUndo(): Promise<void> {
  try {
    const { keys, backupPath } = await importAllData();
    if (keys.length === 0) return;
    toaster.create({
      title: "Backup imported",
      description:
        "Your previous data was saved first. Undo now, or restore it later from Export & Backup on the Data page.",
      type: "success",
      duration: 15000,
      action: backupPath ? { label: "Undo", onClick: () => undoImport(backupPath) } : undefined,
    });
  } catch (e) {
    toaster.create({
      title: "Import failed",
      description: `${e instanceof Error ? e.message : String(e)}. Your data was not changed.`,
      type: "error",
    });
  }
}
