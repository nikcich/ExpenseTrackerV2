import { ChartCard } from "./ChartCard";
import { EXPENSE_CHART_COLOR, INCOME_CHART_COLOR, SAVINGS_CHART_COLOR } from "@/utils/colors";
import { formatCurrency } from "@/utils/utils";
import { useIntro } from "@/hooks/useIntro";
import styles from "./RangeIncomeExpenseChartCard.module.scss";

type Row = { key: string; label: string; value: number; color: string };

export function RangeIncomeExpenseChartCard({
  totalExpenses,
  totalIncome,
  totalSavings,
}: {
  totalExpenses: number;
  totalIncome: number;
  totalSavings: number;
}) {
  const entering = useIntro();
  const income = Math.abs(totalIncome);
  const rows: Row[] = [
    { key: "income", label: "Income", value: income, color: INCOME_CHART_COLOR },
    { key: "expenses", label: "Spent", value: Math.abs(totalExpenses), color: EXPENSE_CHART_COLOR },
    { key: "savings", label: "Saved", value: Math.abs(totalSavings), color: SAVINGS_CHART_COLOR },
  ];
  const max = Math.max(1, ...rows.map((r) => r.value));

  return (
    <ChartCard plain>
      <div className={`${styles.rows} ${entering ? styles.entering : ""}`}>
        {rows.map((r) => (
          <div key={r.key} className={styles.row}>
            <span className={styles.label}>{r.label}</span>
            <div className={styles.track}>
              <div className={styles.bar} style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
            </div>
            <span className={styles.value}>
              {formatCurrency(r.value)}
              {r.key !== "income" && income > 0 && (
                <span className={styles.share}>{Math.round((r.value / income) * 100)}% of income</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </ChartCard>
  );
}
