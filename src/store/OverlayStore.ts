import { createStore } from "./generic-store";
import { registerProfileReset } from "@/store/ProfileStore";

export enum Overlay {
  DateRangeModal = "DateRangeModal",
  EditModal = "EditModal",
  ManualModal = "ManualModal",
  TagModal = "TagModal",
  GroupModal = "GroupModal",
  SettingsModal = "SettingsModal",
  HelpModal = "HelpModal",
  FilterModal = "FilterModal",
  AutoCategorizeModal = "AutoCategorizeModal",
  NearbyShareModal = "NearbyShareModal",
  MigrateDataModal = "MigrateDataModal",
}

type OverlayStore = {
  visibleOverlay: Overlay | undefined;
};

export const { useStore: useOverlayStore, setState: setOverlayStore, getState: getOverlayStore } =
  createStore<OverlayStore>({
    visibleOverlay: undefined,
  });

export const enableOverlay = (overlay: Overlay) => {
  setOverlayStore({ visibleOverlay: overlay });
};

export const closeAllOverlays = () => {
  setOverlayStore({ visibleOverlay: undefined });
};

export const useActiveOverlay = () => {
  const visibleOverlay = useOverlayStore("visibleOverlay");
  return visibleOverlay;
};

registerProfileReset(() => {
  if (getOverlayStore().visibleOverlay !== Overlay.SettingsModal) closeAllOverlays();
});
