import { subMonths } from "date-fns";

export const pad2 = (n: number): string => String(n).padStart(2, "0");

/** "2026-03" for a date. Matches the first 7 characters of an expense's ISO date string. */
export const monthKey = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;

export const endOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);

export function getLast12Months(now: Date = new Date()): Date[] {
  const months: Date[] = [];
  for (let i = 11; i >= 0; i--) {
    months.push(subMonths(now, i));
  }
  return months;
}

export function getLastNYears(n: number = 5, now: Date = new Date()): Date[] {
  const years: Date[] = [];
  for (let i = n - 1; i >= 0; i--) {
    years.push(new Date(now.getFullYear() - i, 0, 1));
  }
  return years;
}
