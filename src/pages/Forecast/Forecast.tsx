import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { addMonths, addDays, differenceInCalendarDays, format, isAfter, parseISO, isValid } from "date-fns";
import { FiPlus } from "react-icons/fi";
import {
  CashFlowEvent,
  PayPeriod,
  IncomeRule,
  ExpenseRule,
  computeCashFlowForecast,
} from "@/utils/cash-flow-forecast";
import { useForecastConfig } from "@/store/store";
import { useAllGroups, useAllTags } from "@/utils/tags";
import { formatCurrency } from "@/utils/utils";
import { INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { LineChart } from "@/components/charts/LineChart";
import { NumberInput } from "@/components/RecordList/RecordList";
import { ExpenseRuleRow, IncomeRuleRow } from "./ForecastRules";
import styles from "./Forecast.module.scss";

const TAG_LIST_ID = "forecast-category-options";
const AVG_DAYS_PER_MONTH = 30.44;
const today = () => format(new Date(), "yyyy-MM-dd");
const inAYear = () => format(addMonths(new Date(), 12), "yyyy-MM-dd");

const formatLongDate = (iso: string) => format(parseISO(iso), "MMM d, yyyy");

type Expanded = { kind: "income" | "expense"; index: number } | null;

const buildDailySeries = (events: CashFlowEvent[], startDate: string, endDate: string) => {
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const x: string[] = [];
  const checking: number[] = [];
  const savings: number[] = [];
  if (!isValid(start) || !isValid(end) || events.length === 0) return { x, checking, savings };

  let cursor = 0;
  let lastChecking = events[0].checking;
  let lastSavings = events[0].savings;
  for (let d = start; !isAfter(d, end); d = addDays(d, 1)) {
    const day = format(d, "yyyy-MM-dd");
    while (cursor < events.length && events[cursor].date <= day) {
      lastChecking = events[cursor].checking;
      lastSavings = events[cursor].savings;
      cursor++;
    }
    x.push(format(d, "MMM d, yyyy"));
    checking.push(lastChecking);
    savings.push(lastSavings);
  }
  return { x, checking, savings };
};

export function Forecast() {
  const [startBalance, setStartBalance] = useState(0);
  const [reserve, setReserve] = useState(0);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [incomeStreams, setIncomeStreams] = useState<IncomeRule[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRule[]>([]);
  const [expanded, setExpanded] = useState<Expanded>(null);

  const allTags = useAllTags();
  const allGroups = useAllGroups();
  const { config: savedConfig, loaded, saveConfig } = useForecastConfig();
  const loadedFromStore = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!loaded || loadedFromStore.current) return;
    loadedFromStore.current = true;
    setStartBalance(savedConfig?.startBalance ?? 0);
    setReserve(savedConfig?.reserve ?? 0);
    setStartDate(savedConfig?.startDate || today());
    setEndDate(savedConfig?.endDate || inAYear());
    setIncomeStreams((savedConfig?.incomeStreams ?? []).map((s) => ({ ...s, payPeriod: s.payPeriod as PayPeriod })));
    setExpenses((savedConfig?.expenses ?? []).map((e) => ({ ...e, period: e.period as PayPeriod })));
  }, [savedConfig, loaded]);

  useEffect(() => {
    if (!loadedFromStore.current) return;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveConfig({ startBalance, reserve, startDate, endDate, incomeStreams, expenses });
    }, 500);
    return () => clearTimeout(saveTimerRef.current);
  }, [startBalance, reserve, startDate, endDate, incomeStreams, expenses, saveConfig]);

  const updateIncome = useCallback((index: number, field: keyof IncomeRule, value: string | number) => {
    setIncomeStreams((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  }, []);

  const updateExpense = useCallback((index: number, field: keyof ExpenseRule, value: string | number) => {
    setExpenses((prev) => prev.map((e, i) => (i === index ? { ...e, [field]: value } : e)));
  }, []);

  const addIncome = useCallback(() => {
    setExpanded({ kind: "income", index: incomeStreams.length });
    setIncomeStreams((prev) => [
      ...prev,
      { amount: 0, payPeriod: "biweekly", firstPaycheckDate: today(), semimonthlyPayday1: 1, semimonthlyPayday2: 15 },
    ]);
  }, [incomeStreams.length]);

  const addExpense = useCallback(() => {
    setExpanded({ kind: "expense", index: expenses.length });
    setExpenses((prev) => [...prev, { day: 1, amount: 0, period: "monthly", firstDate: today() }]);
  }, [expenses.length]);

  const removeIncome = useCallback((index: number) => {
    setIncomeStreams((prev) => prev.filter((_, i) => i !== index));
    setExpanded(null);
  }, []);

  const removeExpense = useCallback((index: number) => {
    setExpenses((prev) => prev.filter((_, i) => i !== index));
    setExpanded(null);
  }, []);

  const toggle = (kind: "income" | "expense", index: number) =>
    setExpanded((cur) => (cur?.kind === kind && cur.index === index ? null : { kind, index }));
  const isOpen = (kind: "income" | "expense", index: number) => expanded?.kind === kind && expanded.index === index;

  const result = useMemo(
    () => computeCashFlowForecast({ startBalance, reserve, startDate, endDate, incomeStreams, expenses }),
    [startBalance, reserve, startDate, endDate, incomeStreams, expenses],
  );

  const series = useMemo(() => buildDailySeries(result.events, startDate, endDate), [result.events, startDate, endDate]);

  const lowestEvent = useMemo(
    () => result.events.reduce<CashFlowEvent | null>((low, e) => (!low || e.checking < low.checking ? e : low), null),
    [result.events],
  );

  const transfers = useMemo(() => result.events.filter((e) => e.type === "transfer"), [result.events]);
  const nextTransfer = useMemo(() => {
    const now = today();
    return transfers.find((t) => t.date >= now) ?? null;
  }, [transfers]);

  const months = useMemo(() => {
    const s = parseISO(startDate);
    const e = parseISO(endDate);
    if (!isValid(s) || !isValid(e)) return 1;
    return Math.max(1, (differenceInCalendarDays(e, s) + 1) / AVG_DAYS_PER_MONTH);
  }, [startDate, endDate]);

  const nameOptions = useMemo(
    () =>
      [...new Set([...allTags, ...allGroups.filter((g) => g !== INCOME_GROUP && g !== SAVINGS_GROUP)])].sort(),
    [allTags, allGroups],
  );

  const eventColorClass = (event: CashFlowEvent): string => {
    if (event.type === "income") return styles.eventIncome;
    if (event.type === "expense") return styles.eventExpense;
    if (event.type === "transfer") return styles.eventTransfer;
    return "";
  };

  if (!loaded) {
    return (
      <GenericPage title="Forecast" hasRange={false} needsData={false}>
        {null}
      </GenericPage>
    );
  }

  const hasRules = incomeStreams.length > 0 || expenses.length > 0;
  const endingTotal = result.summary.endingChecking + result.summary.endingSavings;
  const monthlySurplus = (result.summary.totalIncome - result.summary.totalExpenses) / months;
  const goesNegative = result.summary.lowestChecking < 0;

  return (
    <GenericPage title="Forecast" hasRange={false} needsData={false}>
      <div className={styles.page}>
        {!hasRules ? (
          <div className={styles.introCard}>
            <span className={styles.introTitle}>See where your balance is headed</span>
            <span className={styles.introText}>
              Add your income and regular expenses below. The forecast shows your checking and savings balance day by
              day. Checking keeps the amount you choose, and anything above it moves to savings at the end of each
              month.
            </span>
          </div>
        ) : (
          <>
            <div className={styles.summaryRow}>
              <div className={styles.summaryCard}>
                <span className={styles.summaryCardLabel}>Ending balance</span>
                <span className={styles.summaryCardValue}>{formatCurrency(endingTotal)}</span>
                <span className={styles.summaryCaption}>
                  {formatCurrency(result.summary.endingChecking)} checking · {formatCurrency(result.summary.endingSavings)} savings
                </span>
              </div>
              <div className={styles.summaryCard}>
                <span className={styles.summaryCardLabel}>Lowest checking</span>
                <span className={`${styles.summaryCardValue} ${goesNegative ? styles.valueNeg : ""}`}>
                  {formatCurrency(result.summary.lowestChecking)}
                </span>
                <span className={`${styles.summaryCaption} ${goesNegative ? styles.valueNeg : ""}`}>
                  {lowestEvent ? `on ${formatLongDate(lowestEvent.date)}` : ""}
                  {goesNegative ? " — checking would be overdrawn" : ""}
                </span>
              </div>
              <div className={styles.summaryCard}>
                <span className={styles.summaryCardLabel}>Average monthly surplus</span>
                <span className={`${styles.summaryCardValue} ${monthlySurplus < 0 ? styles.valueNeg : styles.valuePos}`}>
                  {formatCurrency(monthlySurplus)}
                </span>
                <span className={styles.summaryCaption}>
                  {formatCurrency(result.summary.totalIncome / months)} in · {formatCurrency(result.summary.totalExpenses / months)} out
                </span>
              </div>
            </div>

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>Transfers to savings</span>
              </div>
              {transfers.length === 0 ? (
                <span className={styles.emptyNote}>
                  No transfers in this period — checking never rises above {formatCurrency(reserve)} at the end of a month.
                </span>
              ) : (
                <div className={styles.transferCard}>
                  {nextTransfer && (
                    <div className={styles.nextTransfer}>
                      <span className={styles.nextTransferLabel}>Next</span>
                      <span className={styles.nextTransferText}>
                        {formatLongDate(nextTransfer.date)} — move{" "}
                        <strong>{formatCurrency(Math.abs(nextTransfer.change ?? 0))}</strong> to savings
                      </span>
                    </div>
                  )}
                  <div className={styles.transferScroll}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Move to savings</th>
                          <th>Checking after</th>
                          <th>Savings after</th>
                        </tr>
                      </thead>
                      <tbody>
                        {transfers.map((t) => (
                          <tr key={t.date} className={t === nextTransfer ? styles.nextRow : undefined}>
                            <td>{formatLongDate(t.date)}</td>
                            <td className={styles.eventTransfer}>{formatCurrency(Math.abs(t.change ?? 0))}</td>
                            <td>{formatCurrency(t.checking)}</td>
                            <td>{formatCurrency(t.savings)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>Plan</span>
          </div>
          <div className={styles.planGrid}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Checking balance today</span>
              <NumberInput value={startBalance} onChange={setStartBalance} />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Keep in checking</span>
              <NumberInput value={reserve} onChange={setReserve} />
              <span className={styles.fieldHint}>Anything above this moves to savings at the end of each month.</span>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>From</span>
              <input className={styles.fieldInput} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>To</span>
              <input className={styles.fieldInput} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>Income</span>
            <button className={styles.addBtn} onClick={addIncome}>
              <FiPlus /> Add income
            </button>
          </div>
          {incomeStreams.length === 0 ? (
            <span className={styles.emptyNote}>Paychecks and other money coming in.</span>
          ) : (
            <div className={styles.ruleList}>
              {incomeStreams.map((stream, i) => (
                <IncomeRuleRow
                  key={i}
                  rule={stream}
                  expanded={isOpen("income", i)}
                  onToggle={() => toggle("income", i)}
                  onChange={(field, value) => updateIncome(i, field, value)}
                  onDelete={() => removeIncome(i)}
                />
              ))}
            </div>
          )}
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionTitle}>Expenses</span>
            <button className={styles.addBtn} onClick={addExpense}>
              <FiPlus /> Add expense
            </button>
          </div>
          {expenses.length === 0 ? (
            <span className={styles.emptyNote}>Rent, bills, subscriptions and other regular costs.</span>
          ) : (
            <div className={styles.ruleList}>
              {expenses.map((exp, i) => (
                <ExpenseRuleRow
                  key={i}
                  rule={exp}
                  tagListId={TAG_LIST_ID}
                  expanded={isOpen("expense", i)}
                  onToggle={() => toggle("expense", i)}
                  onChange={(field, value) => updateExpense(i, field, value)}
                  onDelete={() => removeExpense(i)}
                />
              ))}
            </div>
          )}
          <datalist id={TAG_LIST_ID}>
            {nameOptions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </section>

        {hasRules && series.x.length > 1 && (
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>Balance over time</span>
            </div>
            <div className={styles.chartCard}>
              <div className={styles.chartBody}>
                <LineChart
                  x={series.x}
                  lineShape="hv"
                  legendDirection="h"
                  barCharts={[
                    { name: "Checking", y: series.checking, color: "var(--accent-primary)" },
                    { name: "Savings", y: series.savings, color: "var(--fg-warning)" },
                    { name: "Keep in checking", y: series.x.map(() => reserve), color: "var(--fg-subtle)" },
                  ]}
                />
              </div>
            </div>
          </section>
        )}

        {result.events.length > 1 && (
          <details className={styles.details}>
            <summary className={styles.detailsSummary}>
              Day-by-day detail <span className={styles.detailsCount}>{result.events.length.toLocaleString()} events</span>
            </summary>
            <div className={styles.tableCard}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Event</th>
                    <th>Change</th>
                    <th>Checking</th>
                    <th>Savings</th>
                  </tr>
                </thead>
                <tbody>
                  {result.events.map((ev, i) => (
                    <tr key={i}>
                      <td>{formatLongDate(ev.date)}</td>
                      <td>{ev.event}</td>
                      <td className={eventColorClass(ev)}>
                        {ev.change !== null ? (ev.change >= 0 ? "+" : "") + formatCurrency(ev.change) : ""}
                      </td>
                      <td>{formatCurrency(ev.checking)}</td>
                      <td>{formatCurrency(ev.savings)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </GenericPage>
  );
}
