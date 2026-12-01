import { memo } from "react";
import { FiChevronRight } from "react-icons/fi";
import { Delta } from "./Delta";
import { formatCurrency } from "@/utils/utils";
import styles from "./Overview.module.scss";

export type SummaryKey = "income" | "spent" | "net" | "savings";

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
  const savingsRate = realIncome > 0 ? (savings / realIncome) * 100 : 0;

  const cards = [
    {
      key: "income" as SummaryKey,
      label: "Income",
      value: realIncome,
      caption: "paychecks, refunds",
      prev: prevRealIncome,
      valueClass: styles.valuePos,
      goodUp: true,
      ytd: ytdIncome,
    },
    {
      key: "spent" as SummaryKey,
      label: "Spent",
      value: totalSpent,
      caption: "excludes transfers",
      prev: prevTotalSpent,
      valueClass: styles.valueNeg,
      goodUp: false,
      ytd: ytdSpent,
    },
    {
      key: "net" as SummaryKey,
      label: "Net",
      value: net,
      caption: "income – spend",
      prev: prevNet,
      valueClass: net >= 0 ? styles.valuePos : styles.valueNeg,
      goodUp: true,
      ytd: ytdNet,
    },
    {
      key: "savings" as SummaryKey,
      label: "Savings",
      value: savings,
      caption: "transfers to savings",
      prev: prevSavings,
      valueClass: styles.valueNeutral,
      goodUp: true,
      ytd: ytdSavings,
      rate: `${savingsRate.toFixed(1)}%`,
    },
  ];

  return (
    <div className={styles.summaryRow}>
      {cards.map((c) => {
        const body = (
          <>
            <span className={styles.cardLabel}>{c.label}</span>
            <span className={`${styles.cardValue} ${c.valueClass}`}>{formatCurrency(c.value)}</span>
            {comparisonLabel && (
              <span className={styles.cardComparison}>
                <Delta current={c.value} previous={c.prev} goodUp={c.goodUp} />
                <span className={styles.cardComparisonLabel}>{comparisonLabel}</span>
              </span>
            )}
            {c.rate && <span className={styles.cardRate}>{c.rate} savings rate</span>}
            {showYtd && <span className={styles.cardYtd}>{formatCurrency(c.ytd)} this year</span>}
            <span className={styles.cardCaption}>{c.caption}</span>
          </>
        );
        return onOpen ? (
          <button
            key={c.label}
            className={`${styles.summaryCard} ${styles.summaryCardButton}`}
            onClick={() => onOpen(c.key)}
            aria-label={`${c.label}: ${formatCurrency(c.value)}. Show the transactions`}
          >
            {body}
            <FiChevronRight className={styles.summaryChevron} aria-hidden />
          </button>
        ) : (
          <div key={c.label} className={styles.summaryCard}>
            {body}
          </div>
        );
      })}
    </div>
  );
});
