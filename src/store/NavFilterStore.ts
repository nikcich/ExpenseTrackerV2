import { createStore } from "./generic-store";
import { registerProfileReset } from "@/store/ProfileStore";
import { FilterRule } from "@/utils/custom-filter";

export type NavFilter = {
  rules: FilterRule[];
  source: string;
  returnTo?: string;
};

type NavFilterState = {
  navFilter: NavFilter | null;
};

const store = createStore<NavFilterState>({
  navFilter: null,
});

const { useStore, setState, getState } = store;

const currentAppPath = (): string =>
  __DEMO_USE_HASH_ROUTER__ ? window.location.hash.replace(/^#/, "") || "/" : window.location.pathname;

export const useNavFilter = () => useStore("navFilter");

export const setNavFilter = (rules: FilterRule[], source: string) => {
  setState({ navFilter: { rules, source, returnTo: currentAppPath() } });
};

export const clearNavFilter = () => {
  setState({ navFilter: null });
};

export const takeNavReturn = (): string | null => {
  const current = getState().navFilter;
  if (!current?.returnTo) return null;
  setState({ navFilter: { ...current, returnTo: undefined } });
  return current.returnTo;
};

registerProfileReset(() => clearNavFilter());
