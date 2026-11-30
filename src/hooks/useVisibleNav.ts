import { useMemo } from "react";
import { useSettingsStore } from "@/store/SettingsStore";
import { useHasRsuData, useHasSsdiData } from "@/store/store";
import { NAV_SECTIONS, type NavItem, type NavSection } from "@/types/nav";

export const useVisibleNavSections = (): NavSection[] => {
  const rsuTabEnabled = useSettingsStore("rsuTabEnabled");
  const hasRsuData = useHasRsuData();
  const ssdiTabEnabled = useSettingsStore("ssdiTabEnabled");
  const hasSsdiData = useHasSsdiData();

  return useMemo(() => {
    const isVisible = (item: NavItem) => {
      if (item.conditional === "rsu") return rsuTabEnabled || hasRsuData;
      if (item.conditional === "ssdi") return ssdiTabEnabled || hasSsdiData;
      return true;
    };
    return NAV_SECTIONS.map((section) => ({ ...section, items: section.items.filter(isVisible) })).filter(
      (section) => section.items.length > 0,
    );
  }, [rsuTabEnabled, hasRsuData, ssdiTabEnabled, hasSsdiData]);
};
