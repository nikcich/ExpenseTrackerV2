import { useCallback, useEffect } from "react";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import { toaster } from "@/components/ui/toaster";

export const shareToastId = (offerId: string): string => `share-${offerId}`;

export const ShareNotifications = () => {
  const service = useExpenseTrackerService();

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
          case "applied":
            toaster.dismiss(shareToastId(event.offerId));
            toaster.create({
              title: `Data from ${event.fromName} applied`,
              description: `${event.message}. You can also restore it later from the Data page.`,
              type: "success",
              duration: 15000,
              action: { label: "Undo", onClick: () => undo(event.backupPath) },
            });
            break;
          case "saved":
            toaster.dismiss(shareToastId(event.offerId));
            toaster.create({
              title: `Saved data from ${event.fromName}`,
              description: `${event.message}. Nothing on this device changed — import it later from Data → Import backup.`,
              type: "success",
              duration: 15000,
              action: { label: "Show in folder", onClick: () => service.revealItemInDir(event.path) },
            });
            break;
          case "transferFailed":
            toaster.dismiss(shareToastId(event.offerId));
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
        }
      }),
    [service, undo],
  );

  return null;
};
