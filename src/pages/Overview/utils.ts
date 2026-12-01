import { Expense } from "@/types/types";
import { parseDate } from "@/utils/utils";
import { getExpenseKind, tagLabel } from "@/utils/expense-utils";
import { getDaysInMonth, getMonth, getYear, subMonths } from "date-fns";

export type MonthData = {
  realIncome: number;
  totalSpent: number;
  net: number;
  savings: number;
  categories: { name: string; amount: number }[];
};

export const EMPTY_DATA: MonthData = {
  realIncome: 0,
  totalSpent: 0,
  net: 0,
  savings: 0,
  categories: [],
};

export function getLast12Months(): Date[] {
  const now = new Date();
  const months: Date[] = [];
  for (let i = 11; i >= 0; i--) {
    months.push(subMonths(now, i));
  }
  return months;
}

export function getLastNYears(n: number = 5): Date[] {
  const now = new Date();
  const years: Date[] = [];
  for (let i = n - 1; i >= 0; i--) {
    years.push(new Date(now.getFullYear() - i, 0, 1));
  }
  return years;
}



export function computeMonthData(expenses: Expense[], target: Date): MonthData {
  const income: Expense[] = [];
  const spent: Expense[] = [];
  let savings = 0;

  for (const e of expenses) {
    if (getYear(parseDate(e.date)) !== getYear(target)) continue;
    if (getMonth(parseDate(e.date)) !== getMonth(target)) continue;

    const kind = getExpenseKind(e);
    if (kind === "income") {
      income.push(e);
    } else if (kind === "savings") {
      savings += e.amount;
    } else {
      spent.push(e);
    }
  }

  const realIncome = income.reduce((sum, e) => sum + Math.abs(e.amount), 0);
  const totalSpent = spent.reduce((sum, e) => sum + e.amount, 0);
  const net = realIncome - totalSpent;

  const catMap = new Map<string, number>();
  for (const e of spent) {
    const tag = tagLabel(e);
    catMap.set(tag, (catMap.get(tag) || 0) + e.amount);
  }
  const categories = [...catMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  return { realIncome, totalSpent, net, savings, categories };
}

export function computeYearData(expenses: Expense[], target: Date): MonthData {
  const year = getYear(target);
  const income: Expense[] = [];
  const spent: Expense[] = [];
  let savings = 0;

  for (const e of expenses) {
    if (getYear(parseDate(e.date)) !== year) continue;

    const kind = getExpenseKind(e);
    if (kind === "income") {
      income.push(e);
    } else if (kind === "savings") {
      savings += e.amount;
    } else {
      spent.push(e);
    }
  }

  const realIncome = income.reduce((sum, e) => sum + Math.abs(e.amount), 0);
  const totalSpent = spent.reduce((sum, e) => sum + e.amount, 0);
  const net = realIncome - totalSpent;

  const catMap = new Map<string, number>();
  for (const e of spent) {
    const tag = tagLabel(e);
    catMap.set(tag, (catMap.get(tag) || 0) + e.amount);
  }
  const categories = [...catMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  return { realIncome, totalSpent, net, savings, categories };
}

export function computeAllData(expenses: Expense[]): MonthData {
  const income: Expense[] = [];
  const spent: Expense[] = [];
  let savings = 0;

  for (const e of expenses) {
    const kind = getExpenseKind(e);
    if (kind === "income") {
      income.push(e);
    } else if (kind === "savings") {
      savings += e.amount;
    } else {
      spent.push(e);
    }
  }

  const realIncome = income.reduce((sum, e) => sum + Math.abs(e.amount), 0);
  const totalSpent = spent.reduce((sum, e) => sum + e.amount, 0);
  const net = realIncome - totalSpent;

  const catMap = new Map<string, number>();
  for (const e of spent) {
    const tag = tagLabel(e);
    catMap.set(tag, (catMap.get(tag) || 0) + e.amount);
  }
  const categories = [...catMap.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  return { realIncome, totalSpent, net, savings, categories };
}

export function computeYtdFromExpenses(expenses: Expense[], selectedMonth: Date) {
  const year = selectedMonth.getFullYear();
  const cutoff = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 0, 23, 59, 59);
  let ytdIncome = 0;
  let ytdSpent = 0;
  let ytdSavings = 0;

  for (const e of expenses) {
    const d = parseDate(e.date);
    if (d.getFullYear() !== year) continue;
    if (d > cutoff) continue;

    const kind = getExpenseKind(e);
    if (kind === "income") {
      ytdIncome += Math.abs(e.amount);
    } else if (kind === "savings") {
      ytdSavings += e.amount;
    } else {
      ytdSpent += e.amount;
    }
  }

  const ytdNet = ytdIncome - ytdSpent;
  return { ytdIncome, ytdSpent, ytdNet, ytdSavings };
}

export function getMonthExpenses(expenses: Expense[], target: Date): Expense[] {
  return expenses.filter((e) => {
    if (getYear(parseDate(e.date)) !== getYear(target)) return false;
    if (getMonth(parseDate(e.date)) !== getMonth(target)) return false;
    return true;
  });
}

export function getYearExpenses(expenses: Expense[], target: Date): Expense[] {
  const year = getYear(target);
  return expenses.filter((e) => getYear(parseDate(e.date)) === year);
}

export type Comparison = {
  data: MonthData;
  expenses: Expense[];
  label: string | null;
  partial: boolean;
};

const NO_COMPARISON: Comparison = { data: EMPTY_DATA, expenses: [], label: null, partial: false };

/**
 * What the selected period is compared against. While a month or year is still in
 * progress, its total is measured against the same stretch of the previous one
 * ("Oct 1–5" for "Nov 1–5"), so an early-in-the-month total isn't judged against a
 * whole month. Finished periods compare against the whole previous period.
 */
export function buildComparison(
  expenses: Expense[],
  mode: "MONTHLY" | "YEARLY" | "ALL",
  periods: Date[],
  index: number,
  now: Date = new Date()
): Comparison {
  if (mode === "ALL" || index <= 0) return NO_COMPARISON;

  const current = periods[index];
  const previous = periods[index - 1];

  if (mode === "MONTHLY") {
    const inProgress =
      current.getFullYear() === now.getFullYear() &&
      current.getMonth() === now.getMonth() &&
      now.getDate() < getDaysInMonth(current);
    const through = inProgress ? Math.min(now.getDate(), getDaysInMonth(previous)) : null;
    const month = previous.toLocaleString("default", { month: "short" });
    const items = getMonthExpenses(expenses, previous).filter(
      (e) => through === null || parseDate(e.date).getDate() <= through
    );
    return {
      data: computeAllData(items),
      expenses: items,
      partial: through !== null,
      label: through === null ? `vs ${month}` : through === 1 ? `vs ${month} 1` : `vs ${month} 1–${through}`,
    };
  }

  const lastDayOfYear = now.getMonth() === 11 && now.getDate() === 31;
  const inProgress = current.getFullYear() === now.getFullYear() && !lastDayOfYear;
  const prevYear = previous.getFullYear();
  const items = getYearExpenses(expenses, previous).filter((e) => {
    if (!inProgress) return true;
    const d = parseDate(e.date);
    const m = now.getMonth();
    if (d.getMonth() !== m) return d.getMonth() < m;
    return d.getDate() <= Math.min(now.getDate(), getDaysInMonth(new Date(prevYear, m, 1)));
  });
  return {
    data: computeAllData(items),
    expenses: items,
    partial: inProgress,
    label: inProgress ? `vs ${prevYear} to date` : `vs ${prevYear}`,
  };
}
