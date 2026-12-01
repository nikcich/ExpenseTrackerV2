import { memo, useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { FiAlertTriangle, FiBookOpen, FiCheckCircle, FiChevronRight, FiTag, FiTrendingDown, FiZap } from "react-icons/fi";
import { addDays, format, isValid, parseISO, startOfDay, subMonths } from "date-fns";
import { useExpenses, useIncome } from "@/hooks/expenses";
import { useBudgets, useForecastConfig } from "@/store/store";
import { useSettingsStore } from "@/store/SettingsStore";
import { computeCashFlowForecast, type CashFlowConfig, type PayPeriod } from "@/utils/cash-flow-forecast";
import { computePlanVsActual } from "@/utils/plan-vs-actual";
import { detectAnomalies } from "@/utils/anomalies";
import { getExpenseKind } from "@/utils/expense-utils";
import { formatCurrency } from "@/utils/utils";
import { monthKey } from "@/utils/periods";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { Pages } from "@/types/routes";
import type { Expense } from "@/types/types";
import styles from "./HeadsUp.module.scss";
import { plural } from "@/utils/text";

type Tone = "bad" | "warn" | "good" | "info";

type Item = {
  id: string;
  tone: Tone;
  icon: ReactNode;
  title: string;
  detail?: string;
  onClick: () => void;
};

const WARN_AT = 0.85;
const SEVERITY: Record<Tone, number> = { bad: 0, warn: 1, info: 2, good: 3 };
const MAX_ITEMS = 4;
const REVIEW_DAYS = 7;

const useForecastWarning = (enabled: boolean): Item | null => {
  const navigate = useNavigate();
  const { config, loaded } = useForecastConfig();

  return useMemo(() => {
    if (!enabled || !loaded || !config) return null;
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
      detail: `dips to ${formatCurrency(lowest.checking)} in your forecast`,
      onClick: () => navigate(Pages.Forecast),
    };
  }, [config, loaded, enabled, navigate]);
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
  const isCurrent = useMemo(() => {
    const now = new Date();
    if (mode === "ALL") return true;
    if (mode === "YEARLY") return period.getFullYear() === now.getFullYear();
    return period.getFullYear() === now.getFullYear() && period.getMonth() === now.getMonth();
  }, [mode, period]);
  const forecastWarning = useForecastWarning(isCurrent);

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
      const amount = formatCurrency(worst.actual - worst.budget);
      return {
        id: "budget",
        tone: "bad",
        icon: <FiAlertTriangle />,
        title: isCurrent ? `${worst.category} is ${amount} over budget` : `${worst.category} finished ${amount} over budget`,
        detail: over.length > 1 ? `and ${over.length - 1} more over` : undefined,
        onClick: go,
      };
    }
    if (close.length > 0) {
      const pct = Math.round((close[0].actual / close[0].budget) * 100);
      return {
        id: "budget",
        tone: isCurrent ? "warn" : "info",
        icon: <FiAlertTriangle />,
        title: isCurrent ? `${close[0].category} is at ${pct}% of its budget` : `${close[0].category} finished at ${pct}% of its budget`,
        detail: close.length > 1 ? `and ${close.length - 1} more close` : undefined,
        onClick: go,
      };
    }
    return {
      id: "budget",
      tone: "good",
      icon: <FiCheckCircle />,
      title: isCurrent ? "On track with your budgets" : "Stayed within every budget",
      detail: isCurrent
        ? `${formatCurrency(Math.max(left, 0))} left of ${formatCurrency(plan.totals.budget)}`
        : `${formatCurrency(Math.max(left, 0))} under in total`,
      onClick: go,
    };
  }, [mode, expenses, income, budgets, period, isCurrent, navigate]);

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
    const single = spikes.length === 1;
    return {
      id: "anomalies",
      tone: "warn",
      icon: <FiZap />,
      title: single
        ? `${biggest.category} ${isCurrent ? "is running" : "was"} ${biggest.multiplier.toFixed(1)}× its usual`
        : `${plural(spikes.length, "category", "categories")} ${isCurrent ? "are running high" : "ran high"}`,
      detail: single
        ? `${formatCurrency(biggest.excess)} more than typical`
        : `${biggest.category} the most, ${formatCurrency(biggest.excess)} over usual`,
      onClick: () => navigate(Pages.Anomalies),
    };
  }, [mode, expenses, period, isCurrent, anomalyMultiplier, anomalyMinOver, anomalyWindow, navigate]);

  const untaggedItem = useMemo((): Item | null => {
    const count = periodExpenses.filter((e) => getExpenseKind(e) === "expense" && e.tags.length === 0).length;
    if (count === 0) return null;
    return {
      id: "untagged",
      tone: "info",
      icon: <FiTag />,
      title: `${plural(count, "transaction has", "transactions have")} no tag`,
      detail: "Auto-categorize can sort them",
      onClick: () => enableOverlay(Overlay.AutoCategorizeModal),
    };
  }, [periodExpenses]);

  const reviewItem = useMemo((): Item | null => {
    if (mode !== "MONTHLY") return null;
    const target = isCurrent ? (new Date().getDate() <= REVIEW_DAYS ? subMonths(period, 1) : null) : period;
    if (!target || (!isCurrent && periodExpenses.length === 0)) return null;
    const name = format(target, "MMMM");
    return {
      id: "review",
      tone: "info",
      icon: <FiBookOpen />,
      title: isCurrent ? `Your ${name} review is ready` : `See your ${name} review`,
      detail: "what changed, budgets and highlights",
      onClick: () => navigate(`${Pages.Review}?month=${monthKey(target)}`),
    };
  }, [mode, isCurrent, period, periodExpenses.length, navigate]);

  const items = useMemo(
    () =>
      [forecastWarning, budgetItem, anomalyItem, reviewItem, untaggedItem]
        .filter((i): i is Item => i !== null)
        .sort((a, b) => SEVERITY[a.tone] - SEVERITY[b.tone])
        .slice(0, MAX_ITEMS),
    [forecastWarning, budgetItem, anomalyItem, reviewItem, untaggedItem],
  );

  if (items.length === 0) return null;

  return (
    <div className={styles.row} role="list" aria-label="Highlights">
      {items.map((item) => (
        <button key={item.id} role="listitem" className={`${styles.item} ${styles[item.tone]}`} onClick={item.onClick}>
          <span className={styles.icon} aria-hidden>
            {item.icon}
          </span>
          <span className={styles.text}>
            <span className={styles.title}>{item.title}</span>
            {item.detail && <span className={styles.detail}>{item.detail}</span>}
          </span>
          <FiChevronRight className={styles.chevron} aria-hidden />
        </button>
      ))}
    </div>
  );
});
