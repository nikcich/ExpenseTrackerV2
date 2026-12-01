import { Expense } from "@/types/types";
import { getExpenseKind } from "@/utils/expense-utils";
import { getDaysInMonth } from "date-fns";
import { monthKey } from "@/utils/periods";

export type MonthData = {
  realIncome: number;
  totalSpent: number;
  net: number;
  savings: number;
};

export const EMPTY_DATA: MonthData = {
  realIncome: 0,
  totalSpent: 0,
  net: 0,
  savings: 0,
};

export type OverviewMode = "MONTHLY" | "YEARLY" | "ALL";

/**
 * Expenses grouped by month and by year in a single pass over the data. The groups are keyed by the
 * leading characters of each ISO date string ("2026-03", "2026"), so no dates are parsed, and every
 * group keeps the original order of the expenses.
 */
export type ExpenseIndex = {
  all: Expense[];
  byMonth: Map<string, Expense[]>;
  byYear: Map<string, Expense[]>;
};

export function indexExpenses(expenses: Expense[]): ExpenseIndex {
  const byMonth = new Map<string, Expense[]>();
  const byYear = new Map<string, Expense[]>();
  for (const e of expenses) {
    const month = e.date.slice(0, 7);
    const year = e.date.slice(0, 4);
    const m = byMonth.get(month);
    if (m) m.push(e);
    else byMonth.set(month, [e]);
    const y = byYear.get(year);
    if (y) y.push(e);
    else byYear.set(year, [e]);
  }
  return { all: expenses, byMonth, byYear };
}

const NONE: Expense[] = [];

export const monthItems = (index: ExpenseIndex, target: Date): Expense[] => index.byMonth.get(monthKey(target)) ?? NONE;

export const yearItems = (index: ExpenseIndex, target: Date): Expense[] =>
  index.byYear.get(String(target.getFullYear())) ?? NONE;

export function periodItems(index: ExpenseIndex, mode: OverviewMode, target: Date): Expense[] {
  if (mode === "ALL") return index.all;
  return mode === "MONTHLY" ? monthItems(index, target) : yearItems(index, target);
}

export function summarize(items: Expense[]): MonthData {
  let income = 0;
  let spent = 0;
  let savings = 0;
  for (const e of items) {
    const kind = getExpenseKind(e);
    if (kind === "income") income += Math.abs(e.amount);
    else if (kind === "savings") savings += e.amount;
    else spent += e.amount;
  }
  return { realIncome: income, totalSpent: spent, net: income - spent, savings };
}

export function periodData(index: ExpenseIndex, mode: OverviewMode, periods: Date[]): MonthData[] {
  if (mode === "ALL") return [summarize(index.all)];
  return periods.map((p) => summarize(periodItems(index, mode, p)));
}

/** Everything from January through the end of `selectedMonth`, in that month's year. */
export function ytdThrough(index: ExpenseIndex, selectedMonth: Date) {
  let ytdIncome = 0;
  let ytdSpent = 0;
  let ytdSavings = 0;
  for (let m = 0; m <= selectedMonth.getMonth(); m++) {
    const d = summarize(monthItems(index, new Date(selectedMonth.getFullYear(), m, 1)));
    ytdIncome += d.realIncome;
    ytdSpent += d.totalSpent;
    ytdSavings += d.savings;
  }
  return { ytdIncome, ytdSpent, ytdNet: ytdIncome - ytdSpent, ytdSavings };
}

export type Comparison = {
  data: MonthData;
  expenses: Expense[];
  label: string | null;
  partial: boolean;
};

const NO_COMPARISON: Comparison = { data: EMPTY_DATA, expenses: [], label: null, partial: false };

const dayOf = (e: Expense) => Number(e.date.slice(8, 10));
const monthOf = (e: Expense) => Number(e.date.slice(5, 7)) - 1;

/**
 * What the selected period is compared against. While a month or year is still in
 * progress, its total is measured against the same stretch of the previous one
 * ("Oct 1–5" for "Nov 1–5"), so an early-in-the-month total isn't judged against a
 * whole month. Finished periods compare against the whole previous period.
 */
export function buildComparison(
  index: ExpenseIndex,
  mode: OverviewMode,
  periods: Date[],
  selected: number,
  now: Date = new Date()
): Comparison {
  if (mode === "ALL" || selected <= 0) return NO_COMPARISON;

  const current = periods[selected];
  const previous = periods[selected - 1];

  if (mode === "MONTHLY") {
    const inProgress =
      current.getFullYear() === now.getFullYear() &&
      current.getMonth() === now.getMonth() &&
      now.getDate() < getDaysInMonth(current);
    const through = inProgress ? Math.min(now.getDate(), getDaysInMonth(previous)) : null;
    const month = previous.toLocaleString("default", { month: "short" });
    const all = monthItems(index, previous);
    const items = through === null ? all : all.filter((e) => dayOf(e) <= through);
    return {
      data: summarize(items),
      expenses: items,
      partial: through !== null,
      label: through === null ? `vs ${month}` : through === 1 ? `vs ${month} 1` : `vs ${month} 1–${through}`,
    };
  }

  const lastDayOfYear = now.getMonth() === 11 && now.getDate() === 31;
  const inProgress = current.getFullYear() === now.getFullYear() && !lastDayOfYear;
  const prevYear = previous.getFullYear();
  const all = yearItems(index, previous);
  const items = inProgress
    ? all.filter((e) => {
        const m = now.getMonth();
        const month = monthOf(e);
        if (month !== m) return month < m;
        return dayOf(e) <= Math.min(now.getDate(), getDaysInMonth(new Date(prevYear, m, 1)));
      })
    : all;
  return {
    data: summarize(items),
    expenses: items,
    partial: inProgress,
    label: inProgress ? `vs ${prevYear} to date` : `vs ${prevYear}`,
  };
}
