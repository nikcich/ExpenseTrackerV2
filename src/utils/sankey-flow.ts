import { Expense } from "@/types/types";
import { tagLabel } from "@/utils/expense-utils";
import { colorForName, INCOME_CHART_COLOR, SAVINGS_CHART_COLOR } from "@/utils/colors";
import { Breakdown } from "@/components/charts/BreakdownToggle";
import { SankeyData, SankeyLink, SankeyNode } from "@/components/Sankey/Sankey";

const UNGROUPED = "Ungrouped";
const MIN_VALUE = 0.01;

const INCOME_COLOR = INCOME_CHART_COLOR.slice(0, 7);
const EXPENSES_COLOR = "#3b82f6";
const SAVINGS_COLOR = SAVINGS_CHART_COLOR.slice(0, 7);
const LEFT_OVER_COLOR = "#14b8a6";
const SHORTFALL_COLOR = "#9ca3af";

const sumAmounts = (expenses: Expense[]): number => expenses.reduce((sum, e) => sum + e.amount, 0);

const totalsBy = (expenses: Expense[], keyOf: (e: Expense) => string): [string, number][] => {
  const totals = new Map<string, number>();
  for (const e of expenses) {
    const key = keyOf(e);
    totals.set(key, (totals.get(key) ?? 0) + e.amount);
  }
  return [...totals.entries()]
    .filter(([, value]) => value >= MIN_VALUE)
    .sort(([a, av], [b, bv]) => Number(a === UNGROUPED) - Number(b === UNGROUPED) || bv - av);
};

export function buildCashFlowSankey(
  income: Expense[],
  savings: Expense[],
  trueExpenses: Expense[],
  breakdown: Breakdown,
): SankeyData {
  const incomeTotal = Math.abs(sumAmounts(income));
  const savingsTotal = Math.max(0, sumAmounts(savings));
  const categories = totalsBy(trueExpenses, breakdown === "GROUPS" ? (e) => e.group ?? UNGROUPED : tagLabel);
  const expensesTotal = categories.reduce((sum, [, value]) => sum + value, 0);
  const leftOver = incomeTotal - expensesTotal - savingsTotal;

  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];

  if (incomeTotal >= MIN_VALUE) nodes.push({ id: "income", label: "Income", color: INCOME_COLOR, x: 0 });
  if (leftOver <= -MIN_VALUE) {
    nodes.push({ id: "shortfall", label: "Beyond income", color: SHORTFALL_COLOR, x: 0 });
  }

  let incomeLeft = incomeTotal;
  const fund = (target: string, value: number) => {
    const fromIncome = Math.min(value, incomeLeft);
    if (fromIncome >= MIN_VALUE) links.push({ source: "income", target, value: fromIncome });
    if (value - fromIncome >= MIN_VALUE) links.push({ source: "shortfall", target, value: value - fromIncome });
    incomeLeft -= fromIncome;
  };

  if (expensesTotal >= MIN_VALUE) {
    nodes.push({ id: "expenses", label: "Expenses", color: EXPENSES_COLOR, x: 1 });
    fund("expenses", expensesTotal);
  }
  if (savingsTotal >= MIN_VALUE) {
    nodes.push({ id: "savings", label: "Savings", color: SAVINGS_COLOR, x: 1 });
    fund("savings", savingsTotal);
  }
  if (leftOver >= MIN_VALUE) {
    nodes.push({ id: "left-over", label: "Left over", color: LEFT_OVER_COLOR, x: 1 });
    links.push({ source: "income", target: "left-over", value: leftOver });
  }

  for (const [name, value] of categories) {
    const id = `category:${name}`;
    nodes.push({ id, label: name, color: colorForName(name), x: 2 });
    links.push({ source: "expenses", target: id, value });
  }

  return { nodes, links };
}
