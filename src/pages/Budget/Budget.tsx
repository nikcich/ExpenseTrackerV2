import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SegmentGroup } from "@chakra-ui/react";
import { format, getDaysInMonth } from "date-fns";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { BreakdownToggle, type Breakdown } from "@/components/charts/BreakdownToggle";
import {
  NumberInput,
  RecordActions,
  RecordField,
  RecordFields,
  RecordSection,
  recordInputClass,
} from "@/components/RecordList/RecordList";
import { useExpenses, useIncome } from "@/hooks/expenses";
import { useBudgets, useForecastConfig } from "@/store/store";
import { useSettingsStore } from "@/store/SettingsStore";
import { setNavFilter } from "@/store/NavFilterStore";
import { useAllGroups, useAllTags } from "@/utils/tags";
import { getLast12Months } from "@/pages/Overview/utils";
import { computePlanVsActual, UNGROUPED, type PlanRow } from "@/utils/plan-vs-actual";
import type { CashFlowConfig, PayPeriod } from "@/utils/cash-flow-forecast";
import { categoryRule, dateRangeRules, emptyGroupRule } from "@/utils/custom-filter";
import { formatCurrency } from "@/utils/utils";
import type { BudgetKind, BudgetLine } from "@/types/types";
import { Pages } from "@/types/routes";
import styles from "./Budget.module.scss";

type Span = "MONTH" | "YTD";

type Draft = { kind: BudgetKind; name: string; monthly: number };

const WARN_AT = 0.85;

const pad = (n: number) => String(n).padStart(2, "0");
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

const monthsInSpan = (selected: Date, span: Span): string[] => {
  if (span === "MONTH") return [monthKey(selected)];
  const keys: string[] = [];
  for (let m = 0; m <= selected.getMonth(); m++) {
    keys.push(monthKey(new Date(selected.getFullYear(), m, 1)));
  }
  return keys;
};

const monthBounds = (months: string[]): { start: string; end: string } => {
  const first = months[0];
  const [y, m] = months[months.length - 1].split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return { start: `${first}-01`, end: `${months[months.length - 1]}-${pad(lastDay)}` };
};

const suggestBudget = (actual: number, monthCount: number) =>
  Math.max(10, Math.ceil(actual / Math.max(1, monthCount) / 10) * 10);

const ProgressBar = ({ row }: { row: PlanRow }) => {
  const ratio = row.budget > 0 ? row.actual / row.budget : row.actual > 0 ? 1 : 0;
  const tone = ratio >= 1 ? styles.fillOver : ratio >= WARN_AT ? styles.fillWarn : styles.fillOk;
  const forecastAt = row.hasForecast && row.budget > 0 ? Math.min(row.forecast / row.budget, 1) : null;
  return (
    <span className={styles.bar} aria-hidden>
      <span className={`${styles.fill} ${tone}`} style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
      {forecastAt !== null && (
        <span className={styles.forecastTick} style={{ left: `${forecastAt * 100}%` }} title="Forecast" />
      )}
    </span>
  );
};

export function Budget() {
  const navigate = useNavigate();
  const allExpenses = useExpenses();
  const income = useIncome();
  const { budgets, addBudget, updateBudget, removeBudget } = useBudgets();
  const { config } = useForecastConfig();
  const allTags = useAllTags();
  const allGroups = useAllGroups();
  const disabledTags = useSettingsStore("disabledTags");
  const disabledGroups = useSettingsStore("disabledGroups");

  const monthOptions = useMemo(() => getLast12Months(), []);
  const [selectedIndex, setSelectedIndex] = useState(monthOptions.length - 1);
  const [span, setSpan] = useState<Span>("MONTH");
  const [breakdown, setBreakdown] = useState<Breakdown>("GROUPS");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);

  const expenses = useMemo(
    () =>
      allExpenses.filter(
        (e) =>
          (!disabledTags.some((tag) => e.tags.includes(tag)) || e.tags.length === 0) &&
          (!e.group || !disabledGroups.includes(e.group)),
      ),
    [allExpenses, disabledTags, disabledGroups],
  );

  const forecast = useMemo<CashFlowConfig | null>(
    () =>
      config
        ? {
            ...config,
            incomeStreams: (config.incomeStreams ?? []).map((s) => ({ ...s, payPeriod: s.payPeriod as PayPeriod })),
            expenses: (config.expenses ?? []).map((e) => ({ ...e, period: e.period as PayPeriod | undefined })),
          }
        : null,
    [config],
  );

  const selectedMonth = monthOptions[selectedIndex];
  const months = useMemo(() => monthsInSpan(selectedMonth, span), [selectedMonth, span]);
  const plan = useMemo(
    () => computePlanVsActual({ expenses, income, budgets, forecast, months }),
    [expenses, income, budgets, forecast, months],
  );

  const byGroup = breakdown === "GROUPS";
  const kind: BudgetKind = byGroup ? "group" : "tag";
  const rows = byGroup ? plan.groupRows : plan.tagRows;
  const budgetedRows = rows.filter((r) => r.hasBudget).sort((a, b) => b.actual / (b.budget || 1) - a.actual / (a.budget || 1));
  const unbudgetedRows = rows.filter((r) => !r.hasBudget && r.actual > 0);

  const lineFor = useCallback(
    (row: PlanRow): BudgetLine | undefined =>
      budgets.find((b) => b.kind === kind && b.name.toLowerCase() === row.category.toLowerCase()),
    [budgets, kind],
  );

  const handleOpen = useCallback(
    (row: PlanRow) => {
      const { start, end } = monthBounds(months);
      const isGroup = row.key.startsWith("group:");
      const categoryFilter =
        isGroup && row.category === UNGROUPED ? emptyGroupRule() : categoryRule(isGroup ? "group" : "tags", row.category);
      setNavFilter([...dateRangeRules(start, end), categoryFilter], `Budget · ${row.category}`);
      navigate(Pages.TableView);
    },
    [months, navigate],
  );

  const toggleRow = (row: PlanRow) => {
    setDraft(null);
    if (expanded === row.key) {
      setExpanded(null);
      return;
    }
    setEditAmount(lineFor(row)?.monthly ?? 0);
    setExpanded(row.key);
  };

  const startDraft = (initial?: Partial<Draft>) => {
    setExpanded(null);
    setDraft({ kind, name: "", monthly: 0, ...initial });
  };

  const saveDraft = () => {
    if (!draft || !draft.name.trim() || draft.monthly <= 0) return;
    addBudget({ kind: draft.kind, name: draft.name.trim(), monthly: draft.monthly });
    setBreakdown(draft.kind === "group" ? "GROUPS" : "TAGS");
    setDraft(null);
  };

  const monthCount = months.length;
  const hasGroupBudgets = budgets.some((b) => b.kind === "group");
  const showForecast = forecast !== null && plan.totals.forecast > 0;
  const remaining = plan.totals.budget - plan.totals.actual;
  const unbudgetedSpending = plan.groupRows.filter((r) => !r.hasBudget).reduce((sum, r) => sum + r.actual, 0);
  const isCurrentMonth = span === "MONTH" && monthKey(selectedMonth) === monthKey(new Date());
  const daysLeft = isCurrentMonth ? getDaysInMonth(selectedMonth) - new Date().getDate() : null;
  const periodLabel = span === "MONTH" ? format(selectedMonth, "MMMM yyyy") : `${selectedMonth.getFullYear()} so far`;
  const nameOptions = (draft?.kind ?? kind) === "tag" ? [...allTags].sort() : allGroups;
  const draftDuplicate =
    !!draft && budgets.some((b) => b.kind === draft.kind && b.name.toLowerCase() === draft.name.trim().toLowerCase());

  return (
    <GenericPage
      title="Budget"
      hasRange={false}
      needsData={false}
      actions={
        <div className={styles.headerActions}>
          <div className={styles.stepper}>
            <button
              className={styles.stepBtn}
              onClick={() => setSelectedIndex(Math.max(0, selectedIndex - 1))}
              disabled={selectedIndex === 0}
              aria-label="Previous month"
            >
              <FiChevronLeft />
            </button>
            <span className={styles.stepLabel}>{format(selectedMonth, "MMM yyyy")}</span>
            <button
              className={styles.stepBtn}
              onClick={() => setSelectedIndex(Math.min(monthOptions.length - 1, selectedIndex + 1))}
              disabled={selectedIndex === monthOptions.length - 1}
              aria-label="Next month"
            >
              <FiChevronRight />
            </button>
          </div>
          <SegmentGroup.Root value={span} onValueChange={(e) => setSpan(e.value as Span)}>
            <SegmentGroup.Indicator />
            <SegmentGroup.Items
              items={[
                { value: "MONTH", label: "Month" },
                { value: "YTD", label: "Year to date" },
              ]}
            />
          </SegmentGroup.Root>
        </div>
      }
    >
      <div className={styles.page}>
        <div className={styles.tileRow}>
          {hasGroupBudgets && (
            <div className={styles.tile}>
              <span className={styles.tileLabel}>{remaining >= 0 ? "Remaining" : "Over budget"}</span>
              <span className={`${styles.tileValue} ${remaining >= 0 ? styles.positive : styles.negative}`}>
                {formatCurrency(Math.abs(remaining))}
              </span>
              <span className={styles.tileCaption}>
                of {formatCurrency(plan.totals.budget)} budgeted
                {daysLeft === null ? "" : daysLeft === 0 ? " · last day of the month" : ` · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}
              </span>
            </div>
          )}
          <div className={styles.tile}>
            <span className={styles.tileLabel}>Spent</span>
            <span className={styles.tileValue}>{formatCurrency(plan.totals.actual)}</span>
            <span className={styles.tileCaption}>
              {hasGroupBudgets && unbudgetedSpending > 0
                ? `${formatCurrency(unbudgetedSpending)} outside your budgets`
                : periodLabel}
            </span>
          </div>
          {showForecast && (
            <div className={styles.tile}>
              <span className={styles.tileLabel}>Forecast</span>
              <span className={styles.tileValue}>{formatCurrency(plan.totals.forecast)}</span>
              <span className={styles.tileCaption}>
                planned spending · {formatCurrency(plan.income.actual)} of {formatCurrency(plan.income.forecast)} income
              </span>
            </div>
          )}
        </div>

        <RecordSection
          title="Budgets"
          description={
            byGroup
              ? `Monthly limits per group${span === "YTD" ? `, × ${monthCount} months` : ""}. Group budgets make up the totals above.`
              : `Optional limits for individual tags${span === "YTD" ? `, × ${monthCount} months` : ""}. These aren't included in the totals.`
          }
          addLabel="Add budget"
          onAdd={() => startDraft()}
          actions={<BreakdownToggle value={breakdown} onChange={setBreakdown} />}
        >
          {budgetedRows.length === 0 && !draft ? (
            <div className={styles.intro}>
              <span className={styles.introTitle}>
                {budgets.length === 0 ? "Set a monthly limit and see how you're tracking" : `No ${byGroup ? "group" : "tag"} budgets yet`}
              </span>
              <span className={styles.introText}>
                {budgets.length === 0
                  ? "Add a budget for a group like Essentials or a tag like Food. Each one shows a bar that fills as you spend and turns red if you go over."
                  : `Add one with “Add budget”, or use “Set budget” on anything below.`}
              </span>
            </div>
          ) : (
            <div className={styles.list}>
              {draft && (
                <div className={`${styles.row} ${styles.rowOpen}`}>
                  <div className={styles.rowBody}>
                    <span className={styles.draftTitle}>New budget</span>
                    <RecordFields>
                      <RecordField label="Budget for">
                        <select
                          className={recordInputClass}
                          value={draft.kind}
                          onChange={(e) => setDraft({ ...draft, kind: e.target.value as BudgetKind, name: "" })}
                        >
                          <option value="group">A group</option>
                          <option value="tag">A tag</option>
                        </select>
                      </RecordField>
                      <RecordField
                        label="Name"
                        error={draftDuplicate}
                        hint={draftDuplicate ? "There's already a budget for this — open it to change the amount." : undefined}
                      >
                        <input
                          className={recordInputClass}
                          autoFocus={!draft.name}
                          list="budget-name-options"
                          value={draft.name}
                          placeholder={draft.kind === "tag" ? "e.g. Food" : "e.g. Essentials"}
                          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        />
                        <datalist id="budget-name-options">
                          {nameOptions.map((o) => (
                            <option key={o} value={o} />
                          ))}
                        </datalist>
                      </RecordField>
                      <RecordField label="Per month">
                        <NumberInput
                          autoFocus={!!draft.name}
                          value={draft.monthly}
                          onChange={(n) => setDraft({ ...draft, monthly: n })}
                        />
                      </RecordField>
                    </RecordFields>
                    <RecordActions
                      onCancel={() => setDraft(null)}
                      onSave={saveDraft}
                      saveLabel="Add budget"
                      saveDisabled={!draft.name.trim() || draft.monthly <= 0 || draftDuplicate}
                    />
                  </div>
                </div>
              )}
              {budgetedRows.map((row) => {
                const over = row.actual > row.budget;
                const isOpen = expanded === row.key;
                const line = lineFor(row);
                return (
                  <div key={row.key} className={`${styles.row} ${isOpen ? styles.rowOpen : ""}`}>
                    <button className={styles.rowHeader} onClick={() => toggleRow(row)} aria-expanded={isOpen}>
                      <span className={styles.rowTop}>
                        <span className={styles.rowName}>{row.category}</span>
                        <span className={styles.rowAmounts}>
                          {formatCurrency(row.actual)} <span className={styles.rowOf}>of {formatCurrency(row.budget)}</span>
                        </span>
                        <span className={over ? styles.negative : styles.rowLeft}>
                          {over
                            ? `${formatCurrency(row.actual - row.budget)} over`
                            : `${formatCurrency(row.budget - row.actual)} left`}
                        </span>
                        <FiChevronRight className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`} />
                      </span>
                      <ProgressBar row={row} />
                      {row.hasForecast && (
                        <span className={styles.rowForecast}>Forecast {formatCurrency(row.forecast)}</span>
                      )}
                    </button>
                    {isOpen && line && (
                      <div className={styles.rowBody}>
                        <RecordFields>
                          <RecordField
                            label="Per month"
                            hint={span === "YTD" ? `${formatCurrency(editAmount * monthCount)} for ${monthCount} months` : undefined}
                          >
                            <NumberInput autoFocus value={editAmount} onChange={setEditAmount} />
                          </RecordField>
                        </RecordFields>
                        <div className={styles.rowLinks}>
                          <button className={styles.linkBtn} onClick={() => handleOpen(row)}>
                            See transactions <FiChevronRight />
                          </button>
                        </div>
                        <RecordActions
                          onDelete={() => {
                            removeBudget(line.id);
                            setExpanded(null);
                          }}
                          deleteLabel="Delete budget"
                          onCancel={() => setExpanded(null)}
                          onSave={() => {
                            updateBudget(line.id, { ...line, monthly: editAmount });
                            setExpanded(null);
                          }}
                          saveDisabled={editAmount <= 0}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </RecordSection>

        {unbudgetedRows.length > 0 && (
          <RecordSection
            title="Not budgeted"
            description={`Where you spent in ${periodLabel} without a ${byGroup ? "group" : "tag"} budget.`}
          >
            <div className={styles.list}>
              {unbudgetedRows.map((row) => (
                <div key={row.key} className={styles.plainRow}>
                  <button className={styles.plainName} onClick={() => handleOpen(row)}>
                    {row.category}
                  </button>
                  <span className={styles.plainAmount}>{formatCurrency(row.actual)}</span>
                  {row.category !== UNGROUPED ? (
                    <button
                      className={styles.linkBtn}
                      onClick={() =>
                        startDraft({ kind, name: row.category, monthly: suggestBudget(row.actual, monthCount) })
                      }
                    >
                      Set budget
                    </button>
                  ) : (
                    <span className={styles.plainNote}>No group</span>
                  )}
                </div>
              ))}
            </div>
          </RecordSection>
        )}

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>How this works</summary>
          <div className={styles.detailsBody}>
            <p>
              Budgets are monthly. In Year to date they're multiplied by the months so far. The totals at the top use
              group budgets, and all spending counts against them — including spending in groups with no budget and
              spending with no group — so Remaining is what's left before you go over overall.
            </p>
            <p>
              Tag budgets are optional extra limits and match each expense's first tag. The forecast tick on a bar comes
              from Forecast rules whose name matches the tag or group. Click a budget to change it or see its
              transactions.
            </p>
          </div>
        </details>
      </div>
    </GenericPage>
  );
}
