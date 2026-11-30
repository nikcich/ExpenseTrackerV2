import { useCallback, useMemo, useState } from "react";
import { CoreTable } from "@/components/DataTable/DataTable";
import { EmptyState } from "@/components/ui/empty-state";
import { LineChart } from "@/components/charts/LineChart";
import { BreakdownToggle, Breakdown } from "@/components/charts/BreakdownToggle";
import { DonutChart } from "@/pages/Overview/DonutChart";
import { Expense } from "@/types/types";
import { byGroup, getExpenseKind, ExpenseKind, tagLabel } from "@/utils/expense-utils";
import { FiChevronLeft, FiChevronRight, FiInbox } from "react-icons/fi";
import { format } from "date-fns";
import { SummaryCards } from "@/pages/Overview/SummaryCards";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { setSelection } from "@/store/SelectionStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { formatCurrency, parseLocalDate } from "@/utils/utils";
import styles from "./InsightsView.module.scss";

const isIncomeItem = (e: Expense) => getExpenseKind(e) === "income";
const isSavingsItem = (e: Expense) => getExpenseKind(e) === "savings";

type InsightsStats = {
  income: number;
  spent: number;
  savings: number;
  net: number;
};

function computeStats(items: Expense[]): InsightsStats {
  let income = 0;
  let spent = 0;
  let savings = 0;

  for (const e of items) {
    if (isIncomeItem(e)) {
      income += Math.abs(e.amount);
    } else if (isSavingsItem(e)) {
      savings += e.amount;
    } else {
      spent += e.amount;
    }
  }

  return { income, spent, savings, net: income - spent };
}

const categorize = (
  items: Expense[],
  keyOf: (e: Expense) => string
): { name: string; amount: number }[] => {
  const catMap = new Map<string, number>();
  for (const e of items) {
    if (isIncomeItem(e) || isSavingsItem(e)) continue;
    const key = keyOf(e);
    catMap.set(key, (catMap.get(key) ?? 0) + e.amount);
  }
  return [...catMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);
};

type MonthlySeries = {
  x: string[];
  spent: number[];
  income: number[];
  savings: number[];
};

function computeMonthlySeries(items: Expense[]): MonthlySeries {
  const monthMap = new Map<string, { spent: number; income: number; savings: number }>();
  for (const e of items) {
    const d = parseLocalDate(e.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const entry = monthMap.get(key) ?? { spent: 0, income: 0, savings: 0 };
    if (isIncomeItem(e)) entry.income += Math.abs(e.amount);
    else if (isSavingsItem(e)) entry.savings += e.amount;
    else entry.spent += e.amount;
    monthMap.set(key, entry);
  }
  const keys = [...monthMap.keys()].sort();
  return {
    x: keys.map((k) => {
      const [y, m] = k.split("-").map(Number);
      return new Date(y, m - 1, 1).toLocaleString("default", {
        month: "short",
        year: "numeric",
      });
    }),
    spent: keys.map((k) => monthMap.get(k)?.spent ?? 0),
    income: keys.map((k) => monthMap.get(k)?.income ?? 0),
    savings: keys.map((k) => monthMap.get(k)?.savings ?? 0),
  };
}

type TrendTrace = { name: string; y: number[]; color: string };

const LARGEST_COUNT = 5;

export function InsightsView({
  items,
  emptyTitle,
  emptyDescription,
  variant = "selection",
}: {
  items: Expense[];
  emptyTitle: string;
  emptyDescription: string;
  variant?: "selection" | "group";
}) {
  const [breakdown, setBreakdown] = useState<Breakdown>("GROUPS");
  const [monthFilter, setMonthFilter] = useState<{ mode: "ALL" } | { mode: "MONTHLY"; year: number; month: number }>({
    mode: "ALL",
  });

  const distinctMonths = useMemo(() => {
    const months = new Map<string, { year: number; month: number; date: Date }>();
    for (const e of items) {
      const d = parseLocalDate(e.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (!months.has(key)) months.set(key, { year: d.getFullYear(), month: d.getMonth(), date: new Date(d.getFullYear(), d.getMonth(), 1) });
    }
    return [...months.values()].sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      return a.month - b.month;
    });
  }, [items]);

  const filteredItems = useMemo(() => {
    if (monthFilter.mode === "ALL") return items;
    const { year, month } = monthFilter;
    return items.filter((e) => {
      const d = parseLocalDate(e.date);
      return d.getFullYear() === year && d.getMonth() === month;
    });
  }, [items, monthFilter]);

  const stats = useMemo(() => computeStats(filteredItems), [filteredItems]);
  const series = useMemo(() => computeMonthlySeries(filteredItems), [filteredItems]);

  const groupKind: ExpenseKind | null =
    variant === "group" && filteredItems.length > 0 ? getExpenseKind(filteredItems[0]) : null;
  const groupTotal = useMemo(
    () => filteredItems.reduce((sum, e) => sum + e.amount, 0),
    [filteredItems]
  );

  const tagCategories = useMemo(
    () => categorize(filteredItems, tagLabel),
    [filteredItems]
  );
  const groupCategories = useMemo(() => categorize(filteredItems, byGroup), [filteredItems]);
  const categories =
    breakdown === "GROUPS" ? groupCategories : tagCategories;

  const changeBreakdown = useCallback((next: Breakdown) => {
    setBreakdown(next);
  }, []);

  const meta = useMemo(() => {
    if (filteredItems.length === 0) return null;
    const sorted = [...filteredItems].sort((a, b) => a.date.localeCompare(b.date));
    const startIso = sorted[0].date;
    const endIso = sorted[sorted.length - 1].date;
    const spanDays =
      Math.floor(
        (parseLocalDate(endIso).getTime() - parseLocalDate(startIso).getTime()) /
          86_400_000
      ) + 1;
    const biggestExpense = filteredItems
      .filter((e) => !isIncomeItem(e) && !isSavingsItem(e))
      .reduce<Expense | null>(
        (max, e) => (!max || e.amount > max.amount ? e : max),
        null
      );
    return { startIso, endIso, spanDays, avgPerDay: stats.spent / spanDays, biggestExpense };
  }, [filteredItems, stats.spent]);

  if (items.length === 0) {
    return (
      <div className={styles.emptyState}>
        <EmptyState
          icon={<FiInbox />}
          title={emptyTitle}
          description={emptyDescription}
        />
      </div>
    );
  }

  const trendTraces: TrendTrace[] =
    variant === "group"
      ? [
          groupKind === "income"
            ? { name: "Income", y: series.income, color: "var(--fg-success)" }
            : groupKind === "savings"
              ? { name: "Savings", y: series.savings, color: "var(--fg-warning)" }
              : { name: "Spent", y: series.spent, color: "var(--fg-error)" },
        ]
      : [
          { name: "Spent", y: series.spent, color: "var(--fg-error)" },
          { name: "Income", y: series.income, color: "var(--fg-success)" },
        ];

  const showDonut = variant !== "group" || groupKind === "expense";

  const periodIndex =
    monthFilter.mode === "ALL"
      ? 0
      : distinctMonths.findIndex((m) => m.year === monthFilter.year && m.month === monthFilter.month) + 1;
  const goToPeriod = (i: number) => {
    const clamped = Math.max(0, Math.min(distinctMonths.length, i));
    if (clamped === 0) setMonthFilter({ mode: "ALL" });
    else {
      const m = distinctMonths[clamped - 1];
      setMonthFilter({ mode: "MONTHLY", year: m.year, month: m.month });
    }
  };
  const periodLabel = periodIndex === 0 ? "All time" : format(distinctMonths[periodIndex - 1].date, "MMM yyyy");

  const largest = [...filteredItems]
    .filter((e) => !isIncomeItem(e) && !isSavingsItem(e))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, LARGEST_COUNT);

  const openExpense = (id: string) => {
    setSelection([id]);
    enableOverlay(Overlay.EditModal);
  };

  const groupValueClass =
    groupKind === "income"
      ? styles.valuePos
      : groupKind === "savings"
        ? styles.valueNeutral
        : groupTotal < 0
          ? styles.valuePos
          : "";

  return (
    <>
      <div className={styles.toolbar}>
        {meta && (
          <span className={styles.facts}>
            {filteredItems.length.toLocaleString()} {filteredItems.length === 1 ? "transaction" : "transactions"} ·{" "}
            {format(parseLocalDate(meta.startIso), "MMM d, yyyy")}
            {meta.spanDays > 1 ? ` – ${format(parseLocalDate(meta.endIso), "MMM d, yyyy")} · ${meta.spanDays} days` : ""}
            {stats.spent > 0 ? ` · ${formatCurrency(meta.avgPerDay)}/day spent` : ""}
          </span>
        )}
        {distinctMonths.length > 1 && (
          <div className={styles.stepper}>
            <button
              className={styles.stepBtn}
              onClick={() => goToPeriod(periodIndex - 1)}
              disabled={periodIndex === 0}
              aria-label="Previous period"
            >
              <FiChevronLeft />
            </button>
            <span className={styles.stepLabel}>{periodLabel}</span>
            <button
              className={styles.stepBtn}
              onClick={() => goToPeriod(periodIndex + 1)}
              disabled={periodIndex === distinctMonths.length}
              aria-label="Next period"
            >
              <FiChevronRight />
            </button>
          </div>
        )}
      </div>

      {variant === "group" ? (
        <div className={styles.summaryRow}>
          <div className={styles.summaryCard}>
            <span className={styles.cardLabel}>
              {groupKind === "income" ? "Income" : groupKind === "savings" ? "Savings" : groupTotal < 0 ? "Net reimbursed" : "Total spent"}
            </span>
            <span className={`${styles.cardValue} ${groupValueClass}`}>{formatCurrency(Math.abs(groupTotal))}</span>
            <span className={styles.cardCaption}>
              {groupKind === "income"
                ? "received in this group"
                : groupKind === "savings"
                  ? "moved to savings"
                  : groupTotal < 0
                    ? "refunds outweighed spending"
                    : "across everything in this group"}
            </span>
          </div>
          {meta && (
            <div className={styles.summaryCard}>
              <span className={styles.cardLabel}>Per day</span>
              <span className={styles.cardValue}>{formatCurrency(Math.abs(groupTotal) / meta.spanDays)}</span>
              <span className={styles.cardCaption}>over {meta.spanDays} {meta.spanDays === 1 ? "day" : "days"}</span>
            </div>
          )}
          {meta?.biggestExpense && (
            <div className={styles.summaryCard}>
              <span className={styles.cardLabel}>Largest</span>
              <span className={styles.cardValue}>{formatCurrency(meta.biggestExpense.amount)}</span>
              <span className={styles.cardCaption}>{meta.biggestExpense.description}</span>
            </div>
          )}
        </div>
      ) : (
        <SummaryCards
          realIncome={stats.income}
          totalSpent={stats.spent}
          net={stats.net}
          savings={stats.savings}
          prevRealIncome={0}
          prevTotalSpent={0}
          prevNet={0}
          prevSavings={0}
          ytdIncome={0}
          ytdSpent={0}
          ytdNet={0}
          ytdSavings={0}
          showYtd={false}
          comparisonLabel={null}
        />
      )}

      {(showDonut || series.x.length > 1) && (
        <div className={styles.chartRow} style={showDonut && series.x.length > 1 ? undefined : { gridTemplateColumns: "1fr" }}>
          {showDonut && (
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.cardTitle}>Spending by category</span>
                <BreakdownToggle value={breakdown} onChange={changeBreakdown} />
              </div>
              <DonutChart categories={categories} totalSpent={stats.spent} />
            </div>
          )}
          {series.x.length > 1 && (
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.cardTitle}>By month</span>
              </div>
              <div className={styles.chartBody}>
                <LineChart x={series.x} barCharts={trendTraces} legendDirection="h" />
              </div>
            </div>
          )}
        </div>
      )}

      {largest.length > 1 && (
        <RecordSection title="Largest expenses" description="Click one to edit it.">
          <RecordList>
            {largest.map((e) => (
              <RecordRow
                key={e.id}
                title={e.description || "(no description)"}
                summary={[format(parseLocalDate(e.date), "MMM d, yyyy"), e.tags[0], variant === "group" ? null : e.group]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={formatCurrency(e.amount)}
                expanded={false}
                onToggle={() => openExpense(e.id)}
              />
            ))}
          </RecordList>
        </RecordSection>
      )}

      <div className={`${styles.card} ${styles.tableCard}`}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>
            All transactions <span className={styles.cardCount}>{filteredItems.length.toLocaleString()}</span>
          </span>
        </div>
        <div className={styles.tableWrapper}>
          <CoreTable items={filteredItems} selectable={false} />
        </div>
      </div>
    </>
  );
}
