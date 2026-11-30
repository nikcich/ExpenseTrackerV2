import { format, parseISO, isValid } from "date-fns";
import type { ExpenseRule, IncomeRule, PayPeriod } from "@/utils/cash-flow-forecast";
import { formatCurrency } from "@/utils/utils";

export const PERIOD_OPTIONS: { value: PayPeriod; label: string }[] = [
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "semimonthly", label: "Twice a month" },
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "semiannual", label: "Every 6 months" },
  { value: "annual", label: "Every year" },
];

const ordinal = (n: number): string => {
  const suffixes = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
};

const shortDate = (iso?: string): string | null => {
  if (!iso) return null;
  const d = parseISO(iso);
  return isValid(d) ? format(d, "MMM d, yyyy") : null;
};

const cadence = (period: PayPeriod, rule?: IncomeRule): string => {
  if (period === "semimonthly" && rule) {
    return `on the ${ordinal(rule.semimonthlyPayday1)} and ${ordinal(rule.semimonthlyPayday2)}`;
  }
  return (PERIOD_OPTIONS.find((o) => o.value === period)?.label ?? "").toLowerCase();
};

const join = (parts: (string | null)[]) => parts.filter(Boolean).join(", ");

export const describeIncome = (rule: IncomeRule): string =>
  join([
    `${formatCurrency(rule.amount)} ${cadence(rule.payPeriod, rule)}`,
    rule.payPeriod === "semimonthly" ? null : shortDate(rule.firstPaycheckDate) && `from ${shortDate(rule.firstPaycheckDate)}`,
    shortDate(rule.endDate) && `until ${shortDate(rule.endDate)}`,
  ]);

export const describeExpense = (rule: ExpenseRule): string =>
  join([
    `${formatCurrency(rule.amount)} ${cadence(rule.period ?? "monthly")}`,
    shortDate(rule.firstDate) && `from ${shortDate(rule.firstDate)}`,
    shortDate(rule.endDate) && `until ${shortDate(rule.endDate)}`,
  ]);
