import { useExpensesStore, useRsuSettlements, useBalanceSnapshots, useStocks, useGrants } from "@/store/store";
import { computeRsuPortfolioValue } from "@/utils/rsu-forecast";
import { useCallback, useEffect, useMemo, useState, useDeferredValue, memo } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { SegmentGroup } from "@chakra-ui/react";
import { SummaryCards, type SummaryKey } from "./SummaryCards";
import { HeadsUp } from "./HeadsUp";
import { Sparkline } from "@/components/Sparkline/Sparkline";
import { NetSparkline } from "./NetSparkline";
import { DonutChart } from "./DonutChart";
import { getLast12Months, getLastNYears, computeMonthData, computeYearData, computeAllData, getMonthExpenses, getYearExpenses, computeYtdFromExpenses, buildComparison, EMPTY_DATA } from "./utils";
import { useSettingsStore } from "@/store/SettingsStore";
import { formatCurrency, formatDate, parseLocalDate } from "@/utils/utils";
import { byGroup, getExpenseKind, tagLabel, INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { BreakdownToggle, Breakdown } from "@/components/charts/BreakdownToggle";
import { Expense } from "@/types/types";
import { FilterRule } from "@/utils/custom-filter";
import { setNavFilter } from "@/store/NavFilterStore";
import { categoryRule, emptyGroupRule, dateRangeRules, periodDateRange } from "@/utils/custom-filter";
import { Pages } from "@/types/routes";
import { useNavigate } from "react-router-dom";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { format, subMonths } from "date-fns";
import { setSelection } from "@/store/SelectionStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";

const NET_WORTH_ROWS = 4;
const YEARS_SHOWN = 5;
const LAST_INDEX = { MONTHLY: 11, YEARLY: YEARS_SHOWN - 1, ALL: 0 } as const;
const LARGEST_COUNT = 5;
import styles from "./Overview.module.scss";

function endOfMonth(target: Date): Date {
  return new Date(target.getFullYear(), target.getMonth() + 1, 0, 23, 59, 59);
}

type NetWorthSummary = {
  rsu: number;
  accounts: { name: string; balance: number; isDebt: boolean }[];
  assets: number;
  debts: number;
  net: number;
  hasData: boolean;
};

const NetWorthCard = memo(function NetWorthCard({
  mode,
  cutoffDate,
  asOf,
}: {
  mode: OverviewMode;
  cutoffDate: Date;
  asOf: string;
}) {
  const navigate = useNavigate();
  const { settlements } = useRsuSettlements();
  const { snapshots } = useBalanceSnapshots();
  const { stocks } = useStocks();
  const { grants } = useGrants();

  const netAt = useCallback(
    (cutoff: Date): NetWorthSummary => {
      const stockMap = new Map(stocks.map((s) => [s.id, s]));
      const grantMap = new Map(grants.map((g) => [g.id, g]));
      const rsu = computeRsuPortfolioValue(
        settlements.filter((s) => parseLocalDate(s.date) <= cutoff),
        grantMap,
        stockMap,
      );
      const latest = new Map<string, (typeof snapshots)[number]>();
      for (const s of snapshots) {
        if (parseLocalDate(s.date) > cutoff) continue;
        const existing = latest.get(s.accountName);
        if (!existing || parseLocalDate(s.date) > parseLocalDate(existing.date)) latest.set(s.accountName, s);
      }
      const accounts = [...latest.values()]
        .filter((s) => s.balance !== 0)
        .map((s) => ({ name: s.accountName, balance: Math.abs(s.balance), isDebt: s.type === "debt" }))
        .sort((a, b) => b.balance - a.balance);
      const assets = rsu + accounts.filter((a) => !a.isDebt).reduce((sum, a) => sum + a.balance, 0);
      const debts = accounts.filter((a) => a.isDebt).reduce((sum, a) => sum + a.balance, 0);
      return { rsu, accounts, assets, debts, net: assets - debts, hasData: accounts.length > 0 || rsu > 0 };
    },
    [settlements, snapshots, stocks, grants],
  );

  const summary = useMemo(() => netAt(cutoffDate), [netAt, cutoffDate]);

  const trend = useMemo(() => {
    const steps = mode === "YEARLY" ? 5 : mode === "ALL" ? 12 : 6;
    const points: { label: string; date: Date; value: number; hasData: boolean }[] = [];
    for (let k = steps - 1; k >= 0; k--) {
      let date: Date;
      let label: string;
      if (mode === "YEARLY") {
        date = new Date(cutoffDate.getFullYear() - k, 11, 31, 23, 59, 59);
        label = String(date.getFullYear());
      } else {
        const base = subMonths(new Date(cutoffDate.getFullYear(), cutoffDate.getMonth(), 1), k);
        date = k === 0 ? cutoffDate : endOfMonth(base);
        label = base.toLocaleString("default", { month: "short" });
      }
      const at = netAt(date);
      points.push({ label, date, value: at.net, hasData: at.hasData });
    }
    const firstWithData = points.findIndex((p) => p.hasData);
    const visible = firstWithData === -1 ? [] : points.slice(firstWithData);
    const baselinePoint = mode === "ALL" ? visible[0] : visible[visible.length - 2];
    const baselineLabel =
      mode === "ALL" ? "over the last year" : mode === "YEARLY" ? `vs ${baselinePoint?.label}` : `vs ${baselinePoint ? format(baselinePoint.date, "MMM d") : ""}`;
    return { visible, baseline: baselinePoint, baselineLabel };
  }, [mode, cutoffDate, netAt]);

  if (!summary.hasData) return null;

  const rows = [
    ...summary.accounts,
    ...(summary.rsu > 0 ? [{ name: "RSU holdings", balance: summary.rsu, isDebt: false }] : []),
  ]
    .sort((a, b) => b.balance - a.balance)
    .slice(0, NET_WORTH_ROWS);

  const trendValues = trend.visible.map((p) => p.value);
  const trendLo = trendValues.length ? Math.min(...trendValues) : 0;
  const trendHi = trendValues.length ? Math.max(...trendValues) : 0;
  const trendPad = (trendHi - trendLo || Math.abs(trendHi) * 0.1 || 1) * 0.2;
  const trendRange = { min: trendLo - trendPad, max: trendHi + trendPad };
  const change = trend.baseline ? summary.net - trend.baseline.value : null;
  const hasChange = change !== null && Math.abs(change) >= 1;
  const trendColor = change !== null && change < 0 ? "var(--fg-error)" : "var(--fg-success)";

  return (
    <div className={`${styles.card} ${styles.netWorthCard}`}>
      <div className={styles.cardHeader}>
        <span className={styles.cardTitle}>Net worth</span>
        <button className={styles.linkBtn} onClick={() => navigate(Pages.Accounts)}>
          Accounts <FiChevronRight />
        </button>
      </div>
      <span className={`${styles.netWorthValue} ${summary.net < 0 ? styles.valueNeg : styles.valuePos}`}>
        {formatCurrency(summary.net)}
      </span>
      {hasChange && change !== null && (
        <span className={styles.netWorthChange}>
          <span className={change > 0 ? styles.deltaUp : styles.deltaDown}>
            <span className={styles.deltaArrow}>{change > 0 ? "↑" : "↓"}</span>
            {formatCurrency(Math.abs(change))}
          </span>
          <span className={styles.cardComparisonLabel}>{trend.baselineLabel}</span>
        </span>
      )}
      <span className={styles.cardCaption}>
        {formatCurrency(summary.assets)} assets − {formatCurrency(summary.debts)} debts · as of {asOf}
      </span>
      {trend.visible.length >= 3 && (
        <div className={styles.netWorthTrend}>
          <Sparkline
            data={trend.visible.map((p) => ({ label: p.label, value: p.value }))}
            color={trendColor}
            height={72}
            yMin={trendRange.min}
            yMax={trendRange.max}
            showLabels="auto"
            showArea
            formatValue={formatCurrency}
          />
        </div>
      )}
      <div className={styles.accountList}>
        {rows.map((a) => (
          <div key={a.name} className={styles.accountRow}>
            <span className={styles.accountName}>{a.name}</span>
            <span className={`${styles.accountBalance} ${a.isDebt ? styles.valueNeg : ""}`}>
              {a.isDebt ? "−" : ""}
              {formatCurrency(a.balance)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});

export function Overview() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  if (!ready) return null;

  return <OverviewContent />;
}

type OverviewMode = "MONTHLY" | "YEARLY" | "ALL";

const computeCategories = (
  expenses: Expense[],
  keyOf: (e: Expense) => string
): { name: string; amount: number }[] => {
  const categoryMap = new Map<string, number>();
  for (const e of expenses) {
    if (getExpenseKind(e) !== "expense") continue;
    const key = keyOf(e);
    categoryMap.set(key, (categoryMap.get(key) ?? 0) + e.amount);
  }
  return [...categoryMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);
};

function OverviewContent() {
  const isMobile = useIsMobile();
  const [breakdown, setBreakdown] = useState<Breakdown>("GROUPS");
  const [view, setView] = useState<{ mode: OverviewMode; index: number }>({
    mode: "MONTHLY",
    index: LAST_INDEX.MONTHLY,
  });
  const { mode } = view;
  const periods = useMemo(() => {
    if (mode === "MONTHLY") return getLast12Months();
    if (mode === "YEARLY") return getLastNYears(YEARS_SHOWN);
    return [new Date()];
  }, [mode]);
  const selectedIndex = view.index;
  const setSelectedIndex = useCallback((index: number) => setView((v) => ({ ...v, index })), []);
  const changeMode = useCallback((next: OverviewMode) => setView({ mode: next, index: LAST_INDEX[next] }), []);
  const { value: allExpenses } = useExpensesStore();
  const disabledTags = useSettingsStore("disabledTags");
  const disabledGroups = useSettingsStore("disabledGroups");

  const filteredExpensesRaw = useMemo(() => {
    if (!allExpenses) return [];
    return allExpenses.filter(
      (e) =>
        (!disabledTags.some((tag) => e.tags.includes(tag)) ||
          e.tags.length === 0) &&
        (!e.group || !disabledGroups.includes(e.group))
    );
  }, [allExpenses, disabledTags, disabledGroups]);

  const deferredExpenses = useDeferredValue(filteredExpensesRaw);

  const allPeriodsData = useMemo(() => {
    if (!deferredExpenses) return periods.map(() => EMPTY_DATA);
    if (mode === "ALL") return [computeAllData(deferredExpenses)];
    const fn = mode === "MONTHLY" ? computeMonthData : computeYearData;
    return periods.map((p) => fn(deferredExpenses, p));
  }, [deferredExpenses, periods, mode]);

  const index = mode === "ALL" ? 0 : Math.min(selectedIndex, allPeriodsData.length - 1);
  const current = allPeriodsData[index];
  const comparison = useMemo(
    () => buildComparison(deferredExpenses ?? [], mode, periods, index),
    [deferredExpenses, mode, periods, index],
  );
  const prev = comparison.data;
  const ytd = useMemo(() => {
    if (!deferredExpenses) return { ytdIncome: 0, ytdSpent: 0, ytdNet: 0, ytdSavings: 0 };
    if (mode === "MONTHLY") return computeYtdFromExpenses(deferredExpenses, periods[index]);
    const d = allPeriodsData[index];
    return { ytdIncome: d.realIncome, ytdSpent: d.totalSpent, ytdNet: d.net, ytdSavings: d.savings };
  }, [deferredExpenses, periods, index, mode, allPeriodsData]);
  const sparklineData = useMemo(
    () => (mode === "ALL" ? [] : allPeriodsData.map((d) => d.net)),
    [allPeriodsData, mode]
  );
  const currentExpenses = useMemo(() => {
    if (!deferredExpenses) return [];
    if (mode === "ALL") return deferredExpenses;
    const fn = mode === "MONTHLY" ? getMonthExpenses : getYearExpenses;
    return fn(deferredExpenses, periods[index]);
  }, [deferredExpenses, periods, index, mode]);

  const noData = currentExpenses.length === 0;

  const tagCategories = useMemo(
    () => computeCategories(currentExpenses, tagLabel),
    [currentExpenses]
  );
  const groupCategories = useMemo(() => computeCategories(currentExpenses, byGroup), [currentExpenses]);
  const categories = breakdown === "GROUPS" ? groupCategories : tagCategories;
  const previousCategories = useMemo(() => {
    if (comparison.label === null) return null;
    const list = computeCategories(comparison.expenses, breakdown === "GROUPS" ? byGroup : tagLabel);
    return new Map(list.map((c) => [c.name, c.amount]));
  }, [comparison, breakdown]);

  const cutoffDate = useMemo(
    () =>
      mode === "ALL"
        ? new Date()
        : mode === "MONTHLY"
          ? endOfMonth(periods[index])
          : new Date(periods[index].getFullYear(), 11, 31, 23, 59, 59),
    [mode, periods, index]
  );

  const formatPeriodLabel = useCallback(
    (d: Date) =>
      mode === "MONTHLY"
        ? d.toLocaleString("default", { month: "short", year: "numeric" })
        : String(d.getFullYear()),
    [mode]
  );
  const formatSparkLabel = useCallback(
    (d: Date) =>
      mode === "MONTHLY"
        ? d.toLocaleString("default", { month: "short" })
        : String(d.getFullYear()),
    [mode]
  );

  const navigate = useNavigate();

  const handleOpenCategory = useCallback(
    (name: string, field: "tags" | "group") => {
      const rules: FilterRule[] = [];
      if (field === "group" && name === "Ungrouped") {
        rules.push(emptyGroupRule());
      } else if (name !== "Other") {
        rules.push(categoryRule(field, name));
      }
      if (mode !== "ALL" && periods[index]) {
        const range = periodDateRange(mode, formatPeriodLabel(periods[index]));
        if (range) {
          rules.push(...dateRangeRules(range.start, range.end));
        }
      }
      if (rules.length === 0) return;
      setNavFilter(rules, `Overview · ${name}`);
      navigate(Pages.TableView);
    },
    [mode, periods, index, navigate, formatPeriodLabel]
  );

  const largest = useMemo(
    () =>
      currentExpenses
        .filter((e) => getExpenseKind(e) === "expense")
        .sort((a, b) => b.amount - a.amount)
        .slice(0, LARGEST_COUNT),
    [currentExpenses],
  );

  const periodLabel =
    mode === "ALL" ? "all time" : mode === "MONTHLY" ? format(periods[index], "MMMM yyyy") : String(periods[index].getFullYear());

  const openPeriodInTransactions = () => {
    const rules: FilterRule[] = [];
    if (mode !== "ALL" && periods[index]) {
      const range = periodDateRange(mode, formatPeriodLabel(periods[index]));
      if (range) rules.push(...dateRangeRules(range.start, range.end));
    }
    setNavFilter(rules, `Overview · ${periodLabel}`);
    navigate(Pages.TableView);
  };

  const openSummary = (key: SummaryKey) => {
    if (key === "net") return openPeriodInTransactions();
    const rules: FilterRule[] = [];
    if (mode !== "ALL" && periods[index]) {
      const range = periodDateRange(mode, formatPeriodLabel(periods[index]));
      if (range) rules.push(...dateRangeRules(range.start, range.end));
    }
    if (key === "income") rules.push(categoryRule("group", INCOME_GROUP));
    if (key === "savings") rules.push(categoryRule("group", SAVINGS_GROUP));
    if (key === "spent") rules.push(categoryRule("group", INCOME_GROUP, true), categoryRule("group", SAVINGS_GROUP, true));
    const name = key === "income" ? "Income" : key === "savings" ? "Savings" : "Spending";
    setNavFilter(rules, `Overview · ${name} · ${periodLabel}`);
    navigate(Pages.TableView);
  };

  const openExpense = (id: string) => {
    setSelection([id]);
    enableOverlay(Overlay.EditModal);
  };

  return (
    <GenericPage
      title="Overview"
      hasRange={false}
      actions={
        <div className={styles.headerActions}>
          {mode !== "ALL" && (
            <div className={styles.stepper}>
              <button
                className={styles.stepBtn}
                onClick={() => setSelectedIndex(Math.max(0, index - 1))}
                disabled={index === 0}
                aria-label="Previous period"
              >
                <FiChevronLeft />
              </button>
              <span className={styles.stepLabel}>{formatPeriodLabel(periods[index])}</span>
              <button
                className={styles.stepBtn}
                onClick={() => setSelectedIndex(Math.min(periods.length - 1, index + 1))}
                disabled={index === periods.length - 1}
                aria-label="Next period"
              >
                <FiChevronRight />
              </button>
            </div>
          )}
          <SegmentGroup.Root size={isMobile ? "sm" : "md"} value={mode} onValueChange={(e) => changeMode(e.value as OverviewMode)}>
            <SegmentGroup.Indicator />
            <SegmentGroup.Items
              items={[
                { value: "MONTHLY", label: "Month" },
                { value: "YEARLY", label: "Year" },
                { value: "ALL", label: isMobile ? "All" : "All time" },
              ]}
            />
          </SegmentGroup.Root>
        </div>
      }
    >
      <div className={styles.page}>
        <SummaryCards
          realIncome={current.realIncome}
          totalSpent={current.totalSpent}
          net={current.net}
          savings={current.savings}
          prevRealIncome={prev.realIncome}
          prevTotalSpent={prev.totalSpent}
          prevNet={prev.net}
          prevSavings={prev.savings}
          ytdIncome={ytd.ytdIncome}
          ytdSpent={ytd.ytdSpent}
          ytdNet={ytd.ytdNet}
          ytdSavings={ytd.ytdSavings}
          showYtd={mode === "MONTHLY"}
          comparisonLabel={comparison.label}
          onOpen={openSummary}
        />

        <HeadsUp mode={mode} period={periods[index]} periodExpenses={currentExpenses} />

        {mode !== "ALL" && (
          <div className={`${styles.card} ${styles.trendCard}`}>
            <div className={styles.cardHeader}>
              <span className={styles.cardTitle}>Net by {mode === "MONTHLY" ? "month" : "year"}</span>
            </div>
            <NetSparkline
              data={sparklineData}
              months={periods}
              selectedIndex={index}
              formatLabel={formatSparkLabel}
              onSelect={setSelectedIndex}
            />
          </div>
        )}

        {noData ? (
          <div className={styles.emptyPeriod}>
            No transactions in {periodLabel}.
            {mode !== "ALL" && " Use the arrows above to look at another period."}
          </div>
        ) : (
          <>
            <div className={styles.overviewRow}>
              <div className={`${styles.card} ${styles.donutCard}`}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>Spending by category</span>
                  <BreakdownToggle value={breakdown} onChange={setBreakdown} />
                </div>
                <DonutChart
                  categories={categories}
                  totalSpent={current.totalSpent}
                  previous={previousCategories}
                  onOpen={(name) => handleOpenCategory(name, breakdown === "GROUPS" ? "group" : "tags")}
                />
              </div>
              <NetWorthCard mode={mode} cutoffDate={cutoffDate} asOf={mode === "ALL" ? "today" : format(cutoffDate, "MMM d, yyyy")} />
            </div>

            {largest.length > 0 && (
              <RecordSection
                title="Largest expenses"
                actions={
                  <button className={styles.linkBtn} onClick={openPeriodInTransactions}>
                    See all {currentExpenses.length.toLocaleString()} transactions <FiChevronRight />
                  </button>
                }
              >
                <RecordList>
                  {largest.map((e) => (
                    <RecordRow
                      key={e.id}
                      title={e.description || "(no description)"}
                      summary={[formatDate(e.date), e.tags[0], e.group].filter(Boolean).join(" · ")}
                      trailing={formatCurrency(e.amount)}
                      expanded={false}
                      onToggle={() => openExpense(e.id)}
                    />
                  ))}
                </RecordList>
              </RecordSection>
            )}
          </>
        )}
      </div>
    </GenericPage>
  );
}
