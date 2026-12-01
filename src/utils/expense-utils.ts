import { Expense, NonExpenseTags } from "@/types/types";
import { parseDate } from "./utils";
import { format } from "date-fns";

export const INCOME_GROUP = NonExpenseTags.Income;
export const SAVINGS_GROUP = NonExpenseTags.Savings;

export type ExpenseKind = "income" | "savings" | "expense";

export function getExpenseKind(e: Expense): ExpenseKind {
  if (e.group === INCOME_GROUP || e.tags.includes(INCOME_GROUP)) {
    return "income";
  }
  if (e.group === SAVINGS_GROUP || e.tags.includes(SAVINGS_GROUP)) {
    return "savings";
  }
  return "expense";
}

export function groupBy<T>(
  items: T[],
  keyFn: (item: T) => string | string[]
): Record<string, T[]> {
  return items.reduce(
    (acc, item) => {
      const keys = keyFn(item);
      const keyList = Array.isArray(keys) ? keys : [keys];

      for (const key of keyList) {
        if (!acc[key]) acc[key] = [];
        acc[key].push(item);
      }

      return acc;
    },
    {} as Record<string, T[]>
  );
}

export function groupByMultiple<T>(
  items: T[],
  ...keyFns: ((item: T) => string | string[])[]
): any {
  if (keyFns.length === 0) return items;

  const [firstFn, ...rest] = keyFns;
  const grouped = groupBy(items, firstFn);

  if (rest.length === 0) return grouped;

  for (const key in grouped) {
    grouped[key] = groupByMultiple(grouped[key], ...rest);
  }

  return grouped;
}

export function sumGroupedExpenses(grouped: any) {
  const output: { group: string; total: number }[] = [];

  function recurse(obj: any, parentKey = "") {
    if (Array.isArray(obj)) {
      output.push({
        group: parentKey,
        total: obj.reduce((sum, e) => sum + e.amount, 0),
      });
      return;
    }

    for (const key in obj) {
      const newKey = parentKey ? `${parentKey} > ${key}` : key;
      recurse(obj[key], newKey);
    }
  }

  recurse(grouped);
  return output;
}

export function groupAndSumExpenses<T>(
  expenses: T[],
  ...keyFns: ((item: T) => string | string[])[]
) {
  const grouped = groupByMultiple(expenses, ...keyFns);
  return sumGroupedExpenses(grouped);
}

export function filterYear(data: Expense[], beforeNow: number = 0): Expense[] {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear() - beforeNow, 0, 1);
  const endOfYear = new Date(startOfYear.getFullYear() + 1, 0, 1);

  return data.filter((e) => {
    const d = new Date(e.date);
    return d < endOfYear && d >= startOfYear;
  });
}

export const byYear = (e: Expense) => {
  const year = parseDate(e.date).getFullYear();
  return `${year}‎`;
};
export const byMonth = (e: Expense) => {
  const date = parseDate(e.date);
  const m = date.getMonth();
  const y = date.getFullYear();

  const monthName = new Date(y, m).toLocaleString("default", {
    month: "short",
  });
  return `${monthName} ${y}`;
};
export const byDay = (e: Expense) => {
  const date = parseDate(e.date);
  return format(date, "MM/dd/yyyy");
};
export const tagLabel = (e: Expense) =>
  e.tags[0] || e.group || "Untagged";

export const byTag = (e: Expense) => {
  const emptyTag = e.tags.includes("") || e.tags.length === 0;
  if (e.tags.includes("")) {
    return [tagLabel(e)];
  }
  return !emptyTag ? e.tags : [tagLabel(e)];
};
export const byGroup = (e: Expense) => {
  const kind = getExpenseKind(e);
  if (kind === "income") return INCOME_GROUP;
  if (kind === "savings") return SAVINGS_GROUP;
  return e.group ?? "Ungrouped";
};

type SortDirection = "asc" | "desc";

// Stored dates are "YYYY-MM-DDTHH:mm:ss", which sorts chronologically as plain text, so comparing the
// strings avoids building two Date objects per comparison. Anything else falls back to real dates.
const ISO_LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

/** Ties return 1 (not 0) in both directions, exactly as before, so the order of same-moment rows is unchanged. */
export const compareDates = (date1: string, date2: string, order: SortDirection): number => {
  const fast = ISO_LOCAL.test(date1) && ISO_LOCAL.test(date2);
  const a = fast ? date1 : new Date(date1);
  const b = fast ? date2 : new Date(date2);
  if (order === "asc") {
    return a < b ? -1 : 1;
  }
  return a > b ? -1 : 1;
};
