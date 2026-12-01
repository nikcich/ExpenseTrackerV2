import { createStore } from "./generic-store";
import { enableOverlay, Overlay } from "./OverlayStore";

const store = createStore<{ section: string | undefined }>({ section: undefined });

export const useSettingsNavStore = store.useStore;

export const clearRequestedSettingsSection = () => store.setState({ section: undefined });

export const openSettings = (section?: string) => {
  store.setState({ section });
  enableOverlay(Overlay.SettingsModal);
};
