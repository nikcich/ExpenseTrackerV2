import { useMemo } from "react";
import { format } from "date-fns";
import type { Expense } from "@/types/types";
import { useExpenses, useFilteredExpenses, useFilteredIncome, useFilteredSavings } from "@/hooks/expenses";
import { useDebouncedBrushRange } from "@/store/store";
import { formatCurrency, parseLocalDate } from "@/utils/utils";
import type { ChartWidgetType } from "@/store/ChartsStore";

export type ChartInsight = { value: string; caption: string; tone?: "positive" | "negative" };

const sum = (items: Expense[]) => items.reduce((s, e) => s + e.amount, 0);
const sumAbs = (items: Expense[]) => items.reduce((s, e) => s + Math.abs(e.amount), 0);
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const monthsIn = (items: Expense[], range: [number, number] | undefined): number => {
  if (range) {
    const s = new Date(range[0]);
    const e = new Date(range[1]);
    return Math.max(1, (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth()));
  }
  return Math.max(1, new Set(items.map((e) => e.date.slice(0, 7))).size);
};

const totalsBy = (items: Expense[], keyOf: (e: Expense) => string) => {
  const map = new Map<string, number>();
  for (const e of items) map.set(keyOf(e), (map.get(keyOf(e)) ?? 0) + e.amount);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
};

export function useChartInsights(): Partial<Record<ChartWidgetType, ChartInsight>> {
  const expenses = useFilteredExpenses();
  const income = useFilteredIncome();
  const savings = useFilteredSavings();
  const allExpenses = useExpenses();
  const [range] = useDebouncedBrushRange();

  return useMemo(() => {
    const insights: Partial<Record<ChartWidgetType, ChartInsight>> = {};
    const spent = sum(expenses);
    const earned = sumAbs(income);
    const saved = sum(savings);

    if (expenses.length > 0) {
      const months = monthsIn(expenses, range);
      const [topTag, topTotal] = totalsBy(expenses, (e) => e.tags[0] || "Untagged")[0];
      insights["average-spending"] = {
        value: `${formatCurrency(spent / months)}/mo`,
        caption: `${topTag} is the biggest at ${formatCurrency(topTotal / months)}/mo`,
      };
      insights["tag-stacked"] = {
        value: topTag,
        caption: `${pct(topTotal, spent)}% of spending · ${formatCurrency(topTotal)}`,
      };
      const [topMonth, monthTotal] = totalsBy(expenses, (e) => e.date.slice(0, 7))[0];
      insights["date-grouped"] = {
        value: formatCurrency(monthTotal),
        caption: `Highest month: ${format(parseLocalDate(`${topMonth}-01`), "MMM yyyy")}`,
      };
    }

    if (earned > 0 || spent > 0) {
      const kept = earned - spent;
      insights["income-vs-expenses"] = {
        value: kept >= 0 ? `${formatCurrency(kept)} kept` : `${formatCurrency(-kept)} over`,
        caption: earned > 0 ? `${pct(Math.max(kept, 0), earned)}% of ${formatCurrency(earned)} in` : `${formatCurrency(spent)} out, no income recorded`,
        tone: kept >= 0 ? "positive" : "negative",
      };
    }

    if (earned > 0) {
      insights.sankey = {
        value: `Saved ${pct(saved, earned)}%`,
        caption: `${formatCurrency(saved)} of ${formatCurrency(earned)} to savings`,
      };
    }

    const now = new Date();
    const year = now.getFullYear();
    const dayOfYear = format(now, "MM-dd");
    const thisYear = allExpenses.filter((e) => parseLocalDate(e.date).getFullYear() === year);
    if (thisYear.length > 0) {
      const lastYearToDate = allExpenses.filter((e) => {
        const d = parseLocalDate(e.date);
        return d.getFullYear() === year - 1 && format(d, "MM-dd") <= dayOfYear;
      });
      const current = sum(thisYear);
      const previous = sum(lastYearToDate);
      const earliest = allExpenses.reduce((min, e) => (e.date < min ? e.date : min), "9999");
      const fullPreviousYear = earliest <= `${year - 1}-01-31`;
      const change =
        previous > 0 && fullPreviousYear ? Math.round(((current - previous) / previous) * 100) : null;
      insights["year-to-date"] = {
        value: `${formatCurrency(current)} this year`,
        caption:
          change === null
            ? "spent so far"
            : `${change >= 0 ? "↑" : "↓"} ${Math.abs(change)}% vs the same point last year`,
        tone: change === null ? undefined : change > 0 ? "negative" : "positive",
      };
    }

    return insights;
  }, [expenses, income, savings, allExpenses, range]);
}
