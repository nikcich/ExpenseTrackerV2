import { useMemo } from "react";
import { format, subMonths } from "date-fns";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FiChevronLeft } from "react-icons/fi";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { PeriodStepper } from "@/components/PeriodStepper/PeriodStepper";
import { SummaryCards, type SummaryKey } from "@/components/SummaryPanel/SummaryCards";
import { DonutChart } from "@/components/DonutChart/DonutChart";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { useExpenses, useIncome } from "@/hooks/expenses";
import { useBudgets, useExpensesStore } from "@/store/store";
import { useSettingsStore } from "@/store/SettingsStore";
import { setNavFilter } from "@/store/NavFilterStore";
import { setSelection } from "@/store/SelectionStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { Pages } from "@/types/routes";
import type { Expense } from "@/types/types";
import { categoryRule, dateRangeRules, type FilterRule } from "@/utils/custom-filter";
import { getExpenseKind, INCOME_GROUP, SAVINGS_GROUP, tagLabel } from "@/utils/expense-utils";
import { computePlanVsActual } from "@/utils/plan-vs-actual";
import { detectRecurring } from "@/utils/recurring";
import { endOfMonth, getLast12Months, monthKey, pad2 } from "@/utils/periods";
import { formatCurrency, formatDate, formatPrice } from "@/utils/utils";
import { plural } from "@/utils/text";
import { indexExpenses, monthItems, summarize } from "@/pages/Overview/utils";
import styles from "./Review.module.scss";

const USUAL_MONTHS = 3;
const MOVERS = 3;
const LARGEST = 5;
const WARN_AT = 0.85;
const UNTAGGED = "Untagged";

type Mover = { name: string; amount: number; usual: number; diff: number };

const categoryTotals = (items: Expense[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const e of items) {
    if (getExpenseKind(e) !== "expense") continue;
    const key = tagLabel(e);
    totals.set(key, (totals.get(key) ?? 0) + e.amount);
  }
  for (const [key, amount] of totals) if (amount <= 0) totals.delete(key);
  return totals;
};

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function Review() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { value: allExpenses } = useExpensesStore();
  const expenses = useExpenses();
  const income = useIncome();
  const { budgets } = useBudgets();
  const disabledTags = useSettingsStore("disabledTags");
  const disabledGroups = useSettingsStore("disabledGroups");

  const months = useMemo(() => getLast12Months().map((d) => new Date(d.getFullYear(), d.getMonth(), 1)), []);
  const requested = params.get("month");
  const found = months.findIndex((m) => monthKey(m) === requested);
  const index = found >= 0 ? found : months.length - 2;
  const month = months[index];
  const key = monthKey(month);
  const now = useMemo(() => new Date(), []);
  const inProgress = index === months.length - 1 && now.getDate() < endOfMonth(month).getDate();
  const monthName = format(month, "MMMM");
  const prevMonth = subMonths(month, 1);

  const visible = useMemo(
    () =>
      (allExpenses ?? []).filter(
        (e) =>
          (e.tags.length === 0 || !disabledTags.some((t) => e.tags.includes(t))) &&
          (!e.group || !disabledGroups.includes(e.group)),
      ),
    [allExpenses, disabledTags, disabledGroups],
  );
  const expenseIndex = useMemo(() => indexExpenses(visible), [visible]);
  const items = monthItems(expenseIndex, month);
  const current = summarize(items);
  const previousItems = monthItems(expenseIndex, prevMonth);
  const previous = summarize(previousItems);

  const yearRates = useMemo(() => {
    const rates: number[] = [];
    for (let k = 1; k <= 12; k++) {
      const d = summarize(monthItems(expenseIndex, subMonths(month, k)));
      if (d.realIncome > 0) rates.push(d.savings / d.realIncome);
    }
    return rates;
  }, [expenseIndex, month]);

  const categories = useMemo(
    () => [...categoryTotals(items).entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    [items],
  );
  const previousCategories = useMemo(() => categoryTotals(previousItems), [previousItems]);

  const movers = useMemo(() => {
    const usual = new Map<string, number>();
    for (let k = 1; k <= USUAL_MONTHS; k++) {
      for (const [name, amount] of categoryTotals(monthItems(expenseIndex, subMonths(month, k)))) {
        usual.set(name, (usual.get(name) ?? 0) + amount / USUAL_MONTHS);
      }
    }
    const names = new Set([...usual.keys(), ...categories.map((c) => c.name)]);
    const amounts = new Map(categories.map((c) => [c.name, c.amount]));
    const all: Mover[] = [...names].map((name) => {
      const amount = amounts.get(name) ?? 0;
      const typical = usual.get(name) ?? 0;
      return { name, amount, usual: typical, diff: amount - typical };
    });
    const meaningful = all.filter((m) => m.name !== UNTAGGED && Math.abs(m.diff) >= 20);
    return {
      up: meaningful.filter((m) => m.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, MOVERS),
      down: meaningful.filter((m) => m.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, MOVERS),
    };
  }, [expenseIndex, month, categories]);

  const budgetRows = useMemo(() => {
    if (budgets.length === 0) return [];
    const plan = computePlanVsActual({ expenses, income, budgets, forecast: null, months: [key] });
    return plan.groupRows.filter((r) => r.hasBudget && r.budget > 0).sort((a, b) => b.actual / b.budget - a.actual / a.budget);
  }, [expenses, income, budgets, key]);

  const recurring = useMemo(() => {
    const end = endOfMonth(month);
    const charges = detectRecurring(expenses, end < now ? end : now);
    const thisMonth = charges.filter((c) => c.items.some((e) => e.date.startsWith(key)));
    const total = thisMonth.reduce(
      (sum, c) => sum + c.items.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amount, 0),
      0,
    );
    const changes = thisMonth.filter((c) => c.priceChange && monthKey(c.priceChange.date) === key);
    return { count: thisMonth.length, total, changes };
  }, [expenses, month, key, now]);

  const largest = useMemo(
    () =>
      items
        .filter((e) => getExpenseKind(e) === "expense")
        .sort((a, b) => b.amount - a.amount)
        .slice(0, LARGEST),
    [items],
  );

  const rate = current.realIncome > 0 ? current.savings / current.realIncome : 0;
  const usualRate = yearRates.length ? yearRates.reduce((a, b) => a + b, 0) / yearRates.length : null;
  const bestSince = useMemo(() => {
    if (current.realIncome <= 0) return null;
    for (let k = 1; k <= 12; k++) {
      const d = summarize(monthItems(expenseIndex, subMonths(month, k)));
      if (d.realIncome > 0 && d.savings / d.realIncome >= rate) return k > 2 ? subMonths(month, k) : null;
    }
    return null;
  }, [expenseIndex, month, rate, current.realIncome]);

  const highlights = useMemo(() => {
    const lines: { tone: "good" | "bad" | "info"; text: string }[] = [];
    if (current.realIncome > 0) {
      const ratePct = pct(current.savings, current.realIncome);
      if (bestSince) {
        lines.push({ tone: "good", text: `Your best savings rate since ${format(bestSince, "MMMM")}: ${ratePct}% of your income.` });
      } else if (usualRate !== null) {
        const usualPct = Math.round(usualRate * 100);
        lines.push({
          tone: ratePct >= usualPct ? "good" : "info",
          text:
            ratePct === usualPct
              ? `You saved ${ratePct}% of your income, right on your usual.`
              : `You saved ${ratePct}% of your income, ${ratePct > usualPct ? "above" : "below"} your usual ${usualPct}%.`,
        });
      }
    }
    if (movers.up[0]) {
      lines.push({ tone: "bad", text: `${movers.up[0].name} ran ${formatCurrency(movers.up[0].diff)} above usual.` });
    }
    if (movers.down[0]) {
      lines.push({ tone: "good", text: `${movers.down[0].name} came in ${formatCurrency(-movers.down[0].diff)} under usual.` });
    }
    if (budgetRows.length > 0) {
      const within = budgetRows.filter((r) => r.actual <= r.budget).length;
      lines.push({
        tone: within === budgetRows.length ? "good" : "bad",
        text:
          within === budgetRows.length
            ? `You stayed within every budget${inProgress ? " so far" : ""}.`
            : `${within} of ${plural(budgetRows.length, "budget", "budgets")} stayed on track.`,
      });
    }
    for (const c of recurring.changes.slice(0, 1)) {
      const delta = (c.priceChange?.to ?? 0) - (c.priceChange?.from ?? 0);
      lines.push({ tone: delta > 0 ? "bad" : "good", text: `${c.name} went ${delta > 0 ? "up" : "down"} ${formatPrice(Math.abs(delta))}.` });
    }
    return lines;
  }, [current, bestSince, usualRate, movers, budgetRows, recurring, inProgress]);

  const range = { start: `${key}-01`, end: `${key}-${pad2(endOfMonth(month).getDate())}` };
  const label = format(month, "MMMM yyyy");

  const openFiltered = (rules: FilterRule[], name: string) => {
    setNavFilter([...dateRangeRules(range.start, range.end), ...rules], `Review · ${name}`);
    navigate(Pages.TableView);
  };

  const openSummary = (summaryKey: SummaryKey) => {
    if (summaryKey === "income") return openFiltered([categoryRule("group", INCOME_GROUP)], "Income");
    if (summaryKey === "savings") return openFiltered([categoryRule("group", SAVINGS_GROUP)], "Savings");
    if (summaryKey === "spent")
      return openFiltered([categoryRule("group", INCOME_GROUP, true), categoryRule("group", SAVINGS_GROUP, true)], "Spending");
    return openFiltered([], label);
  };

  const headline =
    items.length === 0
      ? `Nothing recorded in ${monthName}`
      : current.net >= 0
        ? `You kept ${formatCurrency(current.net)} in ${monthName}`
        : `You spent ${formatCurrency(-current.net)} more than you earned in ${monthName}`;

  const goTo = (i: number) => setParams({ month: monthKey(months[i]) }, { replace: true });

  return (
    <GenericPage
      title={`${monthName} review`}
      hasRange={false}
      leading={
        <button className={styles.back} onClick={() => navigate(Pages.Overview)}>
          <FiChevronLeft /> Overview
        </button>
      }
      actions={
        <PeriodStepper
          label={format(month, "MMM yyyy")}
          onPrev={() => goTo(Math.max(0, index - 1))}
          canPrev={index > 0}
          onNext={() => goTo(Math.min(months.length - 1, index + 1))}
          canNext={index < months.length - 1}
        />
      }
    >
      <div className={styles.page}>
        <section className={styles.hero}>
          <span className={styles.eyebrow}>
            {label}
            {inProgress ? " · so far" : ""}
          </span>
          <h2 className={`${styles.headline} ${current.net < 0 ? styles.headlineNeg : ""}`}>{headline}</h2>
          {highlights.length > 0 && (
            <ul className={styles.highlights}>
              {highlights.map((h) => (
                <li key={h.text} className={`${styles.highlight} ${styles[h.tone]}`}>
                  {h.text}
                </li>
              ))}
            </ul>
          )}
        </section>

        {items.length > 0 && (
          <>
            <SummaryCards
              realIncome={current.realIncome}
              totalSpent={current.totalSpent}
              net={current.net}
              savings={current.savings}
              prevRealIncome={previous.realIncome}
              prevTotalSpent={previous.totalSpent}
              prevNet={previous.net}
              prevSavings={previous.savings}
              ytdIncome={0}
              ytdSpent={0}
              ytdNet={0}
              ytdSavings={0}
              showYtd={false}
              comparisonLabel={`vs ${format(prevMonth, "MMM")}`}
              onOpen={openSummary}
            />

            <div className={styles.row}>
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>Where it went</span>
                </div>
                <DonutChart
                  categories={categories}
                  totalSpent={current.totalSpent}
                  previous={previousCategories}
                  onOpen={(name) => name !== "Other" && openFiltered([categoryRule("tags", name)], name)}
                />
              </div>
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.cardTitle}>Compared with usual</span>
                  <span className={styles.cardNote}>avg of the {USUAL_MONTHS} months before</span>
                </div>
                {movers.up.length === 0 && movers.down.length === 0 ? (
                  <span className={styles.quiet}>Every category was close to its usual.</span>
                ) : (
                  <div className={styles.movers}>
                    {[...movers.up, ...movers.down].map((m) => (
                      <button key={m.name} className={styles.mover} onClick={() => openFiltered([categoryRule("tags", m.name)], m.name)}>
                        <span className={styles.moverName}>{m.name}</span>
                        <span className={styles.moverAmount}>{formatCurrency(m.amount)}</span>
                        <span className={m.diff > 0 ? styles.moverUp : styles.moverDown}>
                          {m.diff > 0 ? "↑" : "↓"} {formatCurrency(Math.abs(m.diff))}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {budgetRows.length > 0 && (
              <RecordSection title="Budgets" description={inProgress ? "How each group budget is doing so far." : "How each group budget finished."}>
                <RecordList>
                  {budgetRows.map((r) => {
                    const ratio = r.actual / r.budget;
                    const status = ratio > 1 ? "over" : ratio >= WARN_AT ? "close" : "under";
                    return (
                      <RecordRow
                        key={r.key}
                        title={r.category}
                        summary={
                          <span className={styles.budgetSummary}>
                            <span className={`${styles.budgetBar} ${styles[status]}`}>
                              <span style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
                            </span>
                            {status === "over"
                              ? `${formatCurrency(r.actual - r.budget)} over`
                              : `${formatCurrency(r.budget - r.actual)} left`}
                          </span>
                        }
                        trailing={`${formatCurrency(r.actual)} of ${formatCurrency(r.budget)}`}
                        expanded={false}
                        onToggle={() => navigate(Pages.Budget)}
                      />
                    );
                  })}
                </RecordList>
              </RecordSection>
            )}

            {largest.length > 0 && (
              <RecordSection title="Biggest purchases">
                <RecordList>
                  {largest.map((e) => (
                    <RecordRow
                      key={e.id}
                      title={e.description || "(no description)"}
                      summary={[formatDate(e.date), e.tags[0], e.group].filter(Boolean).join(" · ")}
                      trailing={formatCurrency(e.amount)}
                      expanded={false}
                      onToggle={() => {
                        setSelection([e.id]);
                        enableOverlay(Overlay.EditModal);
                      }}
                    />
                  ))}
                </RecordList>
              </RecordSection>
            )}

            {recurring.count > 0 && (
              <RecordSection
                title="Recurring"
                description={`${formatCurrency(recurring.total)} went to ${plural(recurring.count, "subscription or bill", "subscriptions and bills")} (${pct(recurring.total, current.totalSpent)}% of spending).`}
                actions={
                  <button className={styles.linkBtn} onClick={() => navigate(Pages.Recurring)}>
                    See all
                  </button>
                }
              >
                {recurring.changes.length > 0 && (
                  <RecordList>
                    {recurring.changes.map((c) => {
                      const delta = (c.priceChange?.to ?? 0) - (c.priceChange?.from ?? 0);
                      return (
                        <RecordRow
                          key={c.key}
                          title={c.name}
                          summary={`Price went ${delta > 0 ? "up" : "down"} from ${formatPrice(c.priceChange?.from ?? 0)}`}
                          trailing={formatPrice(c.amount)}
                          expanded={false}
                          onToggle={() => navigate(Pages.Recurring)}
                        />
                      );
                    })}
                  </RecordList>
                )}
              </RecordSection>
            )}
          </>
        )}
      </div>
    </GenericPage>
  );
}
