import { createStore } from "./generic-store";
import { Mode } from "@/types/types";

export type ChartWidgetType =
  | "average-spending"
  | "income-vs-expenses"
  | "date-grouped"
  | "tag-stacked"
  | "year-to-date"
  | "sankey";

/** Plain-language names, kept next to the type so pages can name a chart without loading its widget. */
export const CHART_LABELS: Record<ChartWidgetType, string> = {
  "income-vs-expenses": "Income vs. expenses",
  "average-spending": "Average monthly spending",
  "date-grouped": "Money in & out over time",
  "tag-stacked": "Spending by category",
  "year-to-date": "Year over year",
  sankey: "Where your money goes",
};

type ChartsState = {
  modes: Partial<Record<ChartWidgetType, Mode>>;
};

export const { useStore: useChartsStore, setState: setChartsState } =
  createStore<ChartsState>({ modes: {} }, "charts_layout");

export const useChartMode = (type: ChartWidgetType, fallback: Mode) => {
  const modes = useChartsStore("modes");
  return modes[type] ?? fallback;
};

export const setChartMode = (type: ChartWidgetType, mode: Mode) =>
  setChartsState((prev) => ({ modes: { ...prev.modes, [type]: mode } }));