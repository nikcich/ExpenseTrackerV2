import { memo, useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { FiAlertTriangle, FiCheckCircle, FiChevronRight, FiTag, FiTrendingDown, FiZap } from "react-icons/fi";
import { addDays, format, isValid, parseISO, startOfDay } from "date-fns";
import { useExpenses, useIncome } from "@/hooks/expenses";
import { useBudgets, useForecastConfig } from "@/store/store";
import { useSettingsStore } from "@/store/SettingsStore";
import { computeCashFlowForecast, type CashFlowConfig, type PayPeriod } from "@/utils/cash-flow-forecast";
import { computePlanVsActual } from "@/utils/plan-vs-actual";
import { detectAnomalies } from "@/utils/anomalies";
import { getExpenseKind } from "@/utils/expense-utils";
import { formatCurrency } from "@/utils/utils";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { Pages } from "@/types/routes";
import type { Expense } from "@/types/types";
import styles from "./HeadsUp.module.scss";

type Tone = "bad" | "warn" | "good" | "info";

type Item = {
  id: string;
  tone: Tone;
  icon: ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
};

const WARN_AT = 0.85;
const SEVERITY: Record<Tone, number> = { bad: 0, warn: 1, info: 2, good: 3 };
const MAX_ITEMS = 4;

const pad = (n: number) => String(n).padStart(2, "0");
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const useForecastWarning = (): Item | null => {
  const navigate = useNavigate();
  const { config, loaded } = useForecastConfig();

  return useMemo(() => {
    if (!loaded || !config) return null;
    const incomeStreams = (config.incomeStreams ?? []).map((s) => ({ ...s, payPeriod: s.payPeriod as PayPeriod }));
    const expenses = (config.expenses ?? []).map((e) => ({ ...e, period: e.period as PayPeriod | undefined }));
    if (incomeStreams.length === 0 && expenses.length === 0) return null;

    const today = startOfDay(new Date());
    const forecastConfig: CashFlowConfig = {
      startBalance: config.startBalance ?? 0,
      reserve: config.reserve ?? 0,
      startDate: config.startDate || format(today, "yyyy-MM-dd"),
      endDate: config.endDate || format(addDays(today, 365), "yyyy-MM-dd"),
      incomeStreams,
      expenses,
    };
    const { events } = computeCashFlowForecast(forecastConfig);
    const firstShortfall = events.find((e) => {
      const d = parseISO(e.date);
      return isValid(d) && d >= today && e.checking < 0;
    });
    if (!firstShortfall) return null;

    const lowest = events
      .filter((e) => {
        const d = parseISO(e.date);
        return isValid(d) && d >= today;
      })
      .reduce((low, e) => (e.checking < low.checking ? e : low), firstShortfall);

    return {
      id: "forecast",
      tone: "bad",
      icon: <FiTrendingDown />,
      title: `Checking could run short on ${format(parseISO(firstShortfall.date), "MMM d")}`,
      detail: `Dips to ${formatCurrency(lowest.checking)} in your forecast`,
      onClick: () => navigate(Pages.Forecast),
    };
  }, [config, loaded, navigate]);
};

export const HeadsUp = memo(function HeadsUp({
  mode,
  period,
  periodExpenses,
}: {
  mode: "MONTHLY" | "YEARLY" | "ALL";
  period: Date;
  periodExpenses: Expense[];
}) {
  const navigate = useNavigate();
  const expenses = useExpenses();
  const income = useIncome();
  const { budgets } = useBudgets();
  const anomalyMultiplier = useSettingsStore("anomalyMultiplier");
  const anomalyMinOver = useSettingsStore("anomalyMinOver");
  const anomalyWindow = useSettingsStore("anomalyWindow");
  const forecastWarning = useForecastWarning();

  const budgetItem = useMemo((): Item | null => {
    if (mode !== "MONTHLY" || !expenses || budgets.length === 0) return null;
    const plan = computePlanVsActual({
      expenses,
      income: income ?? [],
      budgets,
      forecast: null,
      months: [monthKey(period)],
    });
    const budgeted = plan.groupRows.filter((r) => r.hasBudget && r.budget > 0);
    if (budgeted.length === 0) return null;

    const over = budgeted.filter((r) => r.actual >= r.budget);
    const close = budgeted.filter((r) => r.actual < r.budget && r.actual / r.budget >= WARN_AT);
    const left = plan.totals.budget - plan.totals.actual;
    const go = () => navigate(Pages.Budget);

    if (over.length > 0) {
      const worst = [...over].sort((a, b) => b.actual - b.budget - (a.actual - a.budget))[0];
      return {
        id: "budget",
        tone: "bad",
        icon: <FiAlertTriangle />,
        title: `${plural(over.length, "budget is", "budgets are")} over`,
        detail: `${worst.category} is ${formatCurrency(worst.actual - worst.budget)} over`,
        onClick: go,
      };
    }
    if (close.length > 0) {
      return {
        id: "budget",
        tone: "warn",
        icon: <FiAlertTriangle />,
        title: `${plural(close.length, "budget is", "budgets are")} almost used up`,
        detail: `${close[0].category} is at ${Math.round((close[0].actual / close[0].budget) * 100)}%`,
        onClick: go,
      };
    }
    return {
      id: "budget",
      tone: "good",
      icon: <FiCheckCircle />,
      title: "On track with your budgets",
      detail: `${formatCurrency(Math.max(left, 0))} left of ${formatCurrency(plan.totals.budget)}`,
      onClick: go,
    };
  }, [mode, expenses, income, budgets, period, navigate]);

  const anomalyItem = useMemo((): Item | null => {
    if (mode === "ALL" || !expenses) return null;
    const prefix = mode === "MONTHLY" ? monthKey(period) : String(period.getFullYear());
    const spikes = detectAnomalies(expenses, {
      multiplier: anomalyMultiplier,
      minOver: anomalyMinOver,
      windowMonths: anomalyWindow,
    }).filter((a) => a.month.startsWith(prefix));
    if (spikes.length === 0) return null;
    const biggest = [...spikes].sort((a, b) => b.excess - a.excess)[0];
    return {
      id: "anomalies",
      tone: "warn",
      icon: <FiZap />,
      title: spikes.length === 1 ? `${biggest.category} spiked` : `${plural(spikes.length, "category spiked", "categories spiked")}`,
      detail:
        spikes.length === 1
          ? `${biggest.multiplier.toFixed(1)}× its usual, ${formatCurrency(biggest.excess)} more`
          : `${biggest.category} the most: ${formatCurrency(biggest.excess)} over usual`,
      onClick: () => navigate(Pages.Anomalies),
    };
  }, [mode, expenses, period, anomalyMultiplier, anomalyMinOver, anomalyWindow, navigate]);

  const untaggedItem = useMemo((): Item | null => {
    const count = periodExpenses.filter((e) => getExpenseKind(e) === "expense" && e.tags.length === 0).length;
    if (count === 0) return null;
    return {
      id: "untagged",
      tone: "info",
      icon: <FiTag />,
      title: `${plural(count, "transaction has", "transactions have")} no tag`,
      detail: "Auto-categorize can sort them for you",
      onClick: () => enableOverlay(Overlay.AutoCategorizeModal),
    };
  }, [periodExpenses]);

  const items = useMemo(
    () =>
      [forecastWarning, budgetItem, anomalyItem, untaggedItem]
        .filter((i): i is Item => i !== null)
        .sort((a, b) => SEVERITY[a.tone] - SEVERITY[b.tone])
        .slice(0, MAX_ITEMS),
    [forecastWarning, budgetItem, anomalyItem, untaggedItem],
  );

  if (items.length === 0) return null;

  const needsAttention = items.some((i) => i.tone === "bad" || i.tone === "warn");

  return (
    <section className={styles.section} aria-label={needsAttention ? "Needs attention" : "At a glance"}>
      <span className={styles.label}>{needsAttention ? "Needs attention" : "At a glance"}</span>
      <div className={styles.grid} role="list">
        {items.map((item) => (
          <button key={item.id} role="listitem" className={`${styles.item} ${styles[item.tone]}`} onClick={item.onClick}>
            <span className={styles.icon} aria-hidden>
              {item.icon}
            </span>
            <span className={styles.text}>
              <span className={styles.title}>{item.title}</span>
              <span className={styles.detail}>{item.detail}</span>
            </span>
            <FiChevronRight className={styles.chevron} aria-hidden />
          </button>
        ))}
      </div>
    </section>
  );
});
