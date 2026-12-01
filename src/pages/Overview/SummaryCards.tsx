import { memo, type ReactNode } from "react";
import { Delta } from "./Delta";
import { formatCurrency } from "@/utils/utils";
import styles from "./SummaryPanel.module.scss";

export type SummaryKey = "income" | "spent" | "net" | "savings";

type Metric = {
  key: SummaryKey;
  label: string;
  value: number;
  prev: number;
  goodUp: boolean;
  tone: string;
  hint: string;
};

export const SummaryCards = memo(function SummaryCards({
  realIncome,
  totalSpent,
  net,
  savings,
  prevRealIncome,
  prevTotalSpent,
  prevNet,
  prevSavings,
  ytdIncome,
  ytdSpent,
  ytdNet,
  ytdSavings,
  showYtd,
  comparisonLabel,
  onOpen,
}: {
  realIncome: number;
  totalSpent: number;
  net: number;
  savings: number;
  prevRealIncome: number;
  prevTotalSpent: number;
  prevNet: number;
  prevSavings: number;
  ytdIncome: number;
  ytdSpent: number;
  ytdNet: number;
  ytdSavings: number;
  showYtd: boolean;
  comparisonLabel: string | null;
  onOpen?: (key: SummaryKey) => void;
}) {
  const savingsRate = realIncome > 0 ? Math.round((savings / realIncome) * 100) : null;

  const hero: Metric = {
    key: "net",
    label: "Net",
    value: net,
    prev: prevNet,
    goodUp: true,
    tone: net >= 0 ? styles.pos : styles.neg,
    hint: "Income minus spending",
  };
  const stats: Metric[] = [
    { key: "income", label: "Income", value: realIncome, prev: prevRealIncome, goodUp: true, tone: styles.pos, hint: "Paychecks and refunds" },
    { key: "spent", label: "Spent", value: totalSpent, prev: prevTotalSpent, goodUp: false, tone: styles.neg, hint: "Spending, not counting transfers to savings" },
    { key: "savings", label: "Saved", value: savings, prev: prevSavings, goodUp: true, tone: styles.neutral, hint: "Transfers to savings" },
  ];

  const render = (m: Metric, className: string, valueClass: string, extra?: ReactNode) => {
    const body = (
      <>
        <span className={styles.label}>{m.label}</span>
        <span className={`${styles.value} ${valueClass} ${m.tone}`}>{formatCurrency(m.value)}</span>
        <span className={styles.sub}>
          {comparisonLabel && <Delta chip current={m.value} previous={m.prev} goodUp={m.goodUp} />}
          {extra}
        </span>
      </>
    );
    return onOpen ? (
      <button
        key={m.key}
        className={`${styles.metric} ${className}`}
        title={m.hint}
        onClick={() => onOpen(m.key)}
        aria-label={`${m.label}: ${formatCurrency(m.value)}. ${m.hint}. Show the transactions`}
      >
        {body}
      </button>
    ) : (
      <div key={m.key} className={`${styles.metric} ${className}`} title={m.hint}>
        {body}
      </div>
    );
  };

  return (
    <section className={styles.panel} aria-label="Summary">
      <div className={styles.main}>
        {render(hero, styles.hero, styles.heroValue, <span>{hero.hint.toLowerCase()}</span>)}
        <div className={styles.stats}>
          {stats.map((m) =>
            render(m, "", "", m.key === "savings" && savingsRate !== null ? <span>{savingsRate}% of income</span> : null),
          )}
        </div>
      </div>
      {(showYtd || comparisonLabel) && (
        <div className={styles.footer}>
          {showYtd ? (
            <span>
              Year to date · Income <strong>{formatCurrency(ytdIncome)}</strong> · Spent <strong>{formatCurrency(ytdSpent)}</strong> · Net{" "}
              <strong>{formatCurrency(ytdNet)}</strong> · Saved <strong>{formatCurrency(ytdSavings)}</strong>
            </span>
          ) : (
            <span />
          )}
          {comparisonLabel && <span>Changes are {comparisonLabel}</span>}
        </div>
      )}
    </section>
  );
});
