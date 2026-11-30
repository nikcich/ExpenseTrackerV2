import { useState, useMemo, useCallback } from "react";
import { useIsMobile } from "@/hooks/useIsMobile";
import { Button } from "@chakra-ui/react";
import { FiChevronLeft, FiChevronRight, FiDownload } from "react-icons/fi";
import {
  NumberInput,
  RecordActions,
  RecordField,
  RecordFields,
  RecordList,
  RecordRow,
  RecordSection,
  recordInputClass,
} from "@/components/RecordList/RecordList";
import { formatCurrency } from "@/utils/utils";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { useSsdiPayPeriods, useSsdiConfig } from "@/store/store";
import { useIncome, useGetExpenseById } from "@/hooks/expenses";
import { ExportReportModal } from "./ExportReportModal";
import { computeMonthlyRows, TWP_LIMIT, formatMonthKeyLabel, type MonthlyRow } from "./ssdiRules";
import { BarChart } from "@/components/charts/BarChart";
import { toaster } from "@/components/ui/toaster";
import { downloadSsdiReport, type SsdiReportData, type SsdiReportYear } from "@/utils/ssdi-report";
import styles from "./SSDI.module.scss";

const formatDate = (d: string) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }) : "\u2014";

const SEARCH_LIMIT = 8;

const shortDate = (d: string) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";

const STATUS_TEXT: Record<string, { label: string; tone: string }> = {
  under: { label: "Under the limit", tone: "ok" },
  grace: { label: "Grace period", tone: "warn" },
  twp: { label: "Trial work month", tone: "info" },
  cessation: { label: "Grace period", tone: "warn" },
  exhausted: { label: "Over the limit", tone: "bad" },
};

const statusKey = (row: MonthlyRow) =>
  row.twpStatus === "under" && row.inCessationPeriod ? "grace" : row.twpStatus;

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function SSDI() {
  const isMobile = useIsMobile();
  const { periods, addPeriod, updatePeriod, removePeriod } = useSsdiPayPeriods();
  const { config, saveConfig } = useSsdiConfig();
  const getExpenseById = useGetExpenseById();
  const income = useIncome();

  const [searchTerm, setSearchTerm] = useState("");
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const previewResults = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const term = searchTerm.toLowerCase();
    return income
      .filter((e) => e.description.toLowerCase().includes(term))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [searchTerm, income]);

  const existingDepositIds = useMemo(
    () => new Set(periods.map((p) => p.depositExpenseId)),
    [periods]
  );

  const addDeposit = useCallback((expenseId: string) => {
    addPeriod({
      id: "",
      beginDate: "",
      endDate: "",
      depositExpenseId: expenseId,
      grossEarnings: 0,
    });
    setAdding(false);
    setSearchTerm("");
    setExpanded(`deposit:${expenseId}`);
  }, [addPeriod]);

  const year = config?.year ?? new Date().getFullYear();
  const sgaAmount = config?.sgaByYear?.[year] ?? 1620;

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(new Date().getFullYear());
    for (const p of periods) {
      if (p.beginDate) years.add(new Date(p.beginDate).getFullYear());
      if (p.endDate) years.add(new Date(p.endDate).getFullYear());
      const exp = getExpenseById(p.depositExpenseId);
      if (exp) years.add(new Date(exp.date).getFullYear());
    }
    return [...years].sort((a, b) => a - b);
  }, [periods, getExpenseById]);

  const filteredPeriods = useMemo(
    () => periods.filter((p) => {
      const expense = getExpenseById(p.depositExpenseId);
      if (expense && new Date(expense.date).getFullYear() === year) return true;
      if (p.beginDate && new Date(p.beginDate).getFullYear() === year) return true;
      if (p.endDate && new Date(p.endDate).getFullYear() === year) return true;
      return false;
    }),
    [periods, year, getExpenseById]
  );

  const { rows: monthlyRows, twpCount, cessationKey, gracePeriodEnd, isCompliant } = useMemo(
    () => computeMonthlyRows(periods, sgaAmount, year, getExpenseById),
    [periods, sgaAmount, year, getExpenseById]
  );

  const chartMonths = useMemo(() => {
    const allMonths = Array.from({ length: 12 }, (_, i) => `${MONTH_NAMES[i]} ${year}`);
    const rowMap = new Map(monthlyRows.map((r) => [r.label, r]));
    return allMonths.map((label) => ({ label, earned: rowMap.get(label)?.earned ?? 0, deposit: rowMap.get(label)?.deposit ?? 0 }));
  }, [monthlyRows, year]);

  const sortedPeriods = useMemo(
    () =>
      [...filteredPeriods].sort((a, b) =>
        (getExpenseById(b.depositExpenseId)?.date ?? "").localeCompare(getExpenseById(a.depositExpenseId)?.date ?? ""),
      ),
    [filteredPeriods, getExpenseById],
  );

  const setYear = (newYear: number) => saveConfig({ ...(config ?? { year: newYear, sgaByYear: {} }), year: newYear });
  const yearIndex = availableYears.indexOf(year);

  const [exportOpen, setExportOpen] = useState(false);

  const exportPdf = useCallback(async (fromYear: number, toYear: number) => {
    setExportOpen(false);
    const yearList = availableYears.filter((y) => y >= fromYear && y <= toYear);

    const years: SsdiReportYear[] = yearList.map((y) => {
      const sga = config?.sgaByYear?.[y] ?? 1620;
      const { rows } = computeMonthlyRows(periods, sga, y, getExpenseById);
      const rowMap = new Map(rows.map((r) => [r.label, r]));
      const yearPeriods = periods
        .filter((p) => {
          const expense = getExpenseById(p.depositExpenseId);
          return (
            (expense && new Date(expense.date).getFullYear() === y) ||
            (p.beginDate && new Date(p.beginDate).getFullYear() === y) ||
            (p.endDate && new Date(p.endDate).getFullYear() === y)
          );
        })
        .sort((a, b) =>
          (getExpenseById(a.depositExpenseId)?.date ?? "").localeCompare(getExpenseById(b.depositExpenseId)?.date ?? "")
        );
      return {
        year: y,
        sgaAmount: sga,
        chartMonths: MONTH_NAMES.map((m) => {
          const row = rowMap.get(`${m} ${y}`);
          return { label: `${m} ${y}`, earned: row?.earned ?? 0, deposit: row?.deposit ?? 0 };
        }),
        months: rows.map((r) => ({
          label: r.label,
          earned: r.earned,
          twpAmount: sga,
          isTwpMonth: r.twpStatus === "twp",
          inCessationPeriod: r.inCessationPeriod,
          dueBenefits: r.inCessationPeriod || r.twpStatus !== "exhausted",
        })),
        periods: yearPeriods.map((p) => {
          const expense = getExpenseById(p.depositExpenseId);
          return {
            employer: expense?.description ?? "\u2014",
            beginDate: formatDate(p.beginDate),
            endDate: formatDate(p.endDate),
            depositDate: expense ? formatDate(expense.date) : "\u2014",
            depositAmount: expense ? Math.abs(expense.amount) : 0,
            grossEarnings: p.grossEarnings,
          };
        }),
      };
    });

    const summary = computeMonthlyRows(periods, config?.sgaByYear?.[toYear] ?? 1620, toYear, getExpenseById);
    const allCompliant = yearList.every(
      (y) => computeMonthlyRows(periods, config?.sgaByYear?.[y] ?? 1620, y, getExpenseById).isCompliant
    );

    const data: SsdiReportData = {
      fromYear,
      toYear,
      twpCount: summary.twpCount,
      twpLimit: TWP_LIMIT,
      cessation: summary.cessationKey ? formatMonthKeyLabel(summary.cessationKey) : "\u2014",
      gracePeriodEnd: summary.gracePeriodEnd ? formatMonthKeyLabel(summary.gracePeriodEnd) : "\u2014",
      isCompliant: allCompliant,
      years,
    };
    try {
      const path = await downloadSsdiReport(data);
      if (path) {
        toaster.create({ title: "Report saved", description: path, type: "success" });
      } else {
        toaster.create({ title: "Export cancelled", description: "No file was saved.", type: "info" });
      }
    } catch (e) {
      toaster.create({ title: "Export failed", description: String(e instanceof Error ? e.message : e), type: "error" });
    }
  }, [availableYears, config, periods, getExpenseById]);

  const twpLeft = Math.max(0, TWP_LIMIT - twpCount);

  return (
    <GenericPage
      title="SSDI"
      hasRange={false}
      needsData={false}
      actions={
        <div className={styles.headerActions}>
          <div className={styles.stepper}>
            <button
              className={styles.stepBtn}
              onClick={() => setYear(availableYears[yearIndex - 1])}
              disabled={yearIndex <= 0}
              aria-label="Previous year"
            >
              <FiChevronLeft />
            </button>
            <span className={styles.stepLabel}>{year}</span>
            <button
              className={styles.stepBtn}
              onClick={() => setYear(availableYears[yearIndex + 1])}
              disabled={yearIndex === availableYears.length - 1}
              aria-label="Next year"
            >
              <FiChevronRight />
            </button>
          </div>
          <Button size="sm" variant="outline" onClick={() => setExportOpen(true)}>
            <FiDownload /> Export PDF
          </Button>
        </div>
      }
    >
      <div className={styles.page}>
        <div className={styles.tileRow}>
          <div className={styles.tile}>
            <span className={styles.tileLabel}>Status</span>
            <span className={`${styles.tileValue} ${isCompliant ? styles.ok : styles.bad}`}>
              {isCompliant ? "On track" : "Over the limit"}
            </span>
            <span className={styles.tileCaption}>
              {isCompliant
                ? "No month this year went over the limit after your trial work months ran out."
                : "Some months went over the limit after trial work and grace months were used up."}
            </span>
          </div>
          <div className={styles.tile}>
            <span className={styles.tileLabel}>Trial work months</span>
            <span className={styles.tileValue}>
              {twpCount} <span className={styles.tileOf}>of {TWP_LIMIT} used</span>
            </span>
            <span className={styles.twpBar} aria-hidden>
              {Array.from({ length: TWP_LIMIT }, (_, i) => (
                <span key={i} className={i < twpCount ? styles.twpUsed : styles.twpFree} />
              ))}
            </span>
            <span className={styles.tileCaption}>
              {twpLeft > 0 ? `${twpLeft} left` : "All used"} · counted over the last 5 years
            </span>
          </div>
          <div className={styles.tile}>
            <span className={styles.tileLabel}>Cessation</span>
            <span className={styles.tileValue}>{cessationKey ? formatMonthKeyLabel(cessationKey) : "Not reached"}</span>
            <span className={styles.tileCaption}>
              {cessationKey && gracePeriodEnd
                ? `Grace period runs through ${formatMonthKeyLabel(gracePeriodEnd)}`
                : "Starts after all 9 trial work months are used"}
            </span>
          </div>
        </div>

        <RecordSection
          title="Months"
          description={`Monthly earnings for ${year}, compared with the ${formatCurrency(sgaAmount)} limit. Change the limit in Settings.`}
        >
          <div className={styles.chartCard}>
            <div className={styles.chartBody}>
              <BarChart
                x={chartMonths.map((m) => (isMobile ? m.label.split(" ")[0] : m.label))}
                barCharts={[
                  { name: "Gross earnings", y: chartMonths.map((m) => m.earned), color: "var(--accent-primary)" },
                  { name: "Deposits", y: chartMonths.map((m) => m.deposit), color: "var(--fg-subtle)" },
                ]}
                legend
                legendDirection="h"
                threshold={{ value: sgaAmount, label: `Limit ${formatCurrency(sgaAmount)}`, color: "var(--fg-error)" }}
              />
            </div>
          </div>
          <RecordList empty="Add pay periods with dates and gross earnings to see each month.">
            {monthlyRows.map((row) => {
              const status = STATUS_TEXT[statusKey(row)];
              return (
                <RecordRow
                  key={row.monthKey}
                  title={row.label}
                  summary={`${formatCurrency(row.deposit)} deposited`}
                  trailing={
                    <span className={styles.monthTrailing}>
                      <span className={`${styles.pill} ${styles[`pill_${status.tone}`]}`}>{status.label}</span>
                      {formatCurrency(row.earned)}
                    </span>
                  }
                  expanded={false}
                />
              );
            })}
          </RecordList>
        </RecordSection>

        <RecordSection
          title="Pay periods"
          description="Each paycheck deposit, with the dates you worked and your gross pay. Earnings are spread across the days worked."
          addLabel="Add pay period"
          onAdd={() => {
            setExpanded(null);
            setAdding(true);
          }}
        >
          <RecordList empty="No pay periods for this year yet. Use “Add pay period” to pick a paycheck deposit.">
            {adding && (
              <RecordRow title="Add pay period" expanded onToggle={() => setAdding(false)}>
                <RecordFields>
                  <RecordField label="Find the paycheck deposit" wide hint="Searches your income by description.">
                    <input
                      className={recordInputClass}
                      autoFocus
                      value={searchTerm}
                      placeholder="e.g. employer name"
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </RecordField>
                </RecordFields>
                {searchTerm.trim() && (
                  <div className={styles.results}>
                    {previewResults.length === 0 ? (
                      <span className={styles.emptyNote}>No income matches “{searchTerm}”.</span>
                    ) : (
                      previewResults.slice(0, SEARCH_LIMIT).map((expense) => {
                        const alreadyAdded = existingDepositIds.has(expense.id);
                        return (
                          <div key={expense.id} className={styles.result}>
                            <span className={styles.resultDate}>{shortDate(expense.date)}</span>
                            <span className={styles.resultDesc}>{expense.description}</span>
                            <span className={styles.resultAmount}>{formatCurrency(Math.abs(expense.amount))}</span>
                            {alreadyAdded ? (
                              <span className={styles.added}>Added</span>
                            ) : (
                              <button className={styles.linkBtn} onClick={() => addDeposit(expense.id)}>
                                Add
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                    {previewResults.length > SEARCH_LIMIT && (
                      <span className={styles.emptyNote}>
                        Showing the {SEARCH_LIMIT} most recent of {previewResults.length} — type more to narrow it down.
                      </span>
                    )}
                  </div>
                )}
              </RecordRow>
            )}
            {sortedPeriods.map((period) => {
              const expense = getExpenseById(period.depositExpenseId);
              const complete = !!period.beginDate && !!period.endDate && period.grossEarnings > 0;
              const rowKey = `deposit:${period.depositExpenseId}`;
              const isOpen = expanded === rowKey;
              const worked =
                period.beginDate && period.endDate ? `worked ${shortDate(period.beginDate)} – ${shortDate(period.endDate)}` : null;
              return (
                <RecordRow
                  key={period.id}
                  title={expense?.description ?? "Deleted deposit"}
                  summary={
                    complete ? (
                      [expense ? `paid ${shortDate(expense.date)}` : null, worked, expense ? `${formatCurrency(Math.abs(expense.amount))} deposit` : null]
                        .filter(Boolean)
                        .join(" · ")
                    ) : (
                      <span className={styles.warnText}>Add the dates worked and gross earnings</span>
                    )
                  }
                  trailing={complete ? formatCurrency(period.grossEarnings) : undefined}
                  expanded={isOpen}
                  onToggle={() => setExpanded(isOpen ? null : rowKey)}
                >
                  <RecordFields>
                    <RecordField label="Started work">
                      <input
                        className={recordInputClass}
                        type="date"
                        value={period.beginDate}
                        onChange={(e) => updatePeriod(period.id, { ...period, beginDate: e.target.value })}
                      />
                    </RecordField>
                    <RecordField label="Ended work">
                      <input
                        className={recordInputClass}
                        type="date"
                        value={period.endDate}
                        onChange={(e) => updatePeriod(period.id, { ...period, endDate: e.target.value })}
                      />
                    </RecordField>
                    <RecordField
                      label="Gross earnings"
                      hint={expense ? `Before taxes — the deposit was ${formatCurrency(Math.abs(expense.amount))}.` : "Before taxes."}
                    >
                      <NumberInput
                        value={period.grossEarnings}
                        onChange={(n) => updatePeriod(period.id, { ...period, grossEarnings: n })}
                      />
                    </RecordField>
                  </RecordFields>
                  <RecordActions
                    onDelete={() => {
                      removePeriod(period.id);
                      setExpanded(null);
                    }}
                    deleteLabel="Remove pay period"
                    onSave={() => setExpanded(null)}
                    saveLabel="Done"
                  />
                </RecordRow>
              );
            })}
          </RecordList>
        </RecordSection>

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>How this works</summary>
          <div className={styles.detailsBody}>
            <p>
              <strong>The limit</strong> (Substantial Gainful Activity, or SGA) is the monthly amount SSA uses to decide
              whether you're working above their threshold. It changes each year — set this year's in Settings.
            </p>
            <p>
              <strong>Trial work months:</strong> any month your gross earnings go over the limit uses one. You get 9
              within a rolling 5-year window, and benefits continue during them.
            </p>
            <p>
              <strong>Cessation and grace period:</strong> the month after your 9th trial work month is the cessation
              month. Benefits still continue for it and the next two months (the grace period). After that, any month
              over the limit shows as Over the limit.
            </p>
            <p>This is a personal tracker, not legal advice — check anything important with SSA.</p>
          </div>
        </details>
      </div>
      {exportOpen && (
        <ExportReportModal
          years={availableYears}
          defaultYear={year}
          onClose={() => setExportOpen(false)}
          onExport={exportPdf}
        />
      )}
    </GenericPage>
  );
}
