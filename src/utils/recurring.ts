import { addDays, addMonths, addYears, differenceInCalendarDays, startOfDay } from "date-fns";
import type { Expense } from "@/types/types";
import type { PayPeriod } from "./cash-flow-forecast";
import { normalizeDescription } from "./auto-categorize";
import { getExpenseKind, tagLabel } from "./expense-utils";
import { parseLocalDate } from "./utils";

export type Cadence = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";

type CadenceDef = {
  cadence: Cadence;
  days: number;
  tolerance: number;
  perMonth: number;
  minCount: number;
  forecastPeriod: PayPeriod;
  label: string;
  next: (d: Date) => Date;
};

const CADENCES: CadenceDef[] = [
  { cadence: "weekly", days: 7, tolerance: 2, perMonth: 52 / 12, minCount: 4, forecastPeriod: "weekly", label: "every week", next: (d) => addDays(d, 7) },
  { cadence: "biweekly", days: 14, tolerance: 3, perMonth: 26 / 12, minCount: 3, forecastPeriod: "biweekly", label: "every 2 weeks", next: (d) => addDays(d, 14) },
  { cadence: "monthly", days: 30.44, tolerance: 5, perMonth: 1, minCount: 3, forecastPeriod: "monthly", label: "every month", next: (d) => addMonths(d, 1) },
  { cadence: "quarterly", days: 91.3, tolerance: 12, perMonth: 1 / 3, minCount: 2, forecastPeriod: "quarterly", label: "every 3 months", next: (d) => addMonths(d, 3) },
  { cadence: "yearly", days: 365.25, tolerance: 20, perMonth: 1 / 12, minCount: 2, forecastPeriod: "annual", label: "every year", next: (d) => addYears(d, 1) },
];

export const CADENCE_LABEL: Record<Cadence, string> = Object.fromEntries(CADENCES.map((c) => [c.cadence, c.label])) as Record<
  Cadence,
  string
>;

export const forecastPeriodFor = (cadence: Cadence): PayPeriod =>
  CADENCES.find((c) => c.cadence === cadence)?.forecastPeriod ?? "monthly";

export type PriceChange = { from: number; to: number; date: Date };

export type RecurringCharge = {
  key: string;
  name: string;
  searchTerm: string;
  cadence: Cadence;
  amount: number;
  monthly: number;
  yearly: number;
  firstDate: Date;
  lastDate: Date;
  nextDate: Date;
  active: boolean;
  priceChange: PriceChange | null;
  tag: string | null;
  group: string | null;
  items: Expense[];
};

const FIT_SHARE = 0.7;
const AMOUNT_SPREAD = 0.2;
const RECENT_CHANGE_DAYS = 120;

export const merchantKey = (description: string): string =>
  normalizeDescription(description)
    .split(" ")
    .filter((t) => t.length > 1 && !/\d/.test(t))
    .slice(0, 3)
    .join(" ");

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const mostCommon = (values: string[]): string | null => {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  let bestCount = 0;
  for (const [v, n] of counts) {
    if (n >= bestCount) {
      best = v;
      bestCount = n;
    }
  }
  return best;
};

const isPriceChange = (from: number, to: number) => Math.abs(to - from) >= Math.max(0.5, Math.abs(from) * 0.02);

const latestPriceChange = (items: { amount: number; date: Date }[], today: Date): PriceChange | null => {
  for (let i = items.length - 1; i > 0; i--) {
    if (!isPriceChange(items[i - 1].amount, items[i].amount)) continue;
    if (differenceInCalendarDays(today, items[i].date) > RECENT_CHANGE_DAYS) return null;
    return { from: items[i - 1].amount, to: items[i].amount, date: items[i].date };
  }
  return null;
};

export function detectRecurring(expenses: Expense[], today: Date = startOfDay(new Date())): RecurringCharge[] {
  const byMerchant = new Map<string, Expense[]>();
  for (const e of expenses) {
    if (e.amount <= 0 || getExpenseKind(e) !== "expense") continue;
    const key = merchantKey(e.description);
    if (!key) continue;
    const list = byMerchant.get(key);
    if (list) list.push(e);
    else byMerchant.set(key, [e]);
  }

  const charges: RecurringCharge[] = [];
  for (const [key, raw] of byMerchant) {
    if (raw.length < 2) continue;
    const items = raw
      .map((e) => ({ e, date: parseLocalDate(e.date), amount: e.amount }))
      .filter((x) => x.date <= today)
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    if (items.length < 2) continue;

    const intervals = items.slice(1).map((x, i) => differenceInCalendarDays(x.date, items[i].date));
    const typical = median(intervals);
    const def = CADENCES.find((c) => Math.abs(typical - c.days) <= c.tolerance);
    if (!def || items.length < def.minCount) continue;
    const fitting = intervals.filter((d) => Math.abs(d - def.days) <= def.tolerance).length;
    if (fitting / intervals.length < FIT_SHARE) continue;

    const typicalAmount = median(items.map((x) => x.amount));
    const steady = items.filter((x) => Math.abs(x.amount - typicalAmount) <= typicalAmount * AMOUNT_SPREAD).length;
    if (steady / items.length < FIT_SHARE) continue;

    const last = items[items.length - 1];
    const nextDate = def.next(last.date);
    const active = differenceInCalendarDays(today, nextDate) <= def.tolerance * 2;
    const amount = last.amount;
    const sortedExpenses = items.map((x) => x.e);

    charges.push({
      key,
      name: mostCommon(sortedExpenses.map((e) => e.description.trim()).filter(Boolean)) ?? key,
      searchTerm: key.split(" ")[0],
      cadence: def.cadence,
      amount,
      monthly: amount * def.perMonth,
      yearly: amount * def.perMonth * 12,
      firstDate: items[0].date,
      lastDate: last.date,
      nextDate,
      active,
      priceChange: latestPriceChange(items, today),
      tag: mostCommon(sortedExpenses.map(tagLabel)),
      group: mostCommon(sortedExpenses.map((e) => e.group ?? "").filter(Boolean)),
      items: sortedExpenses,
    });
  }

  return charges.sort((a, b) => b.monthly - a.monthly);
}

export const recurringTotal = (charges: RecurringCharge[]) =>
  charges.filter((c) => c.active).reduce((sum, c) => sum + c.monthly, 0);
