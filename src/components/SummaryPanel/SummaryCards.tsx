import { memo } from "react";
import { Delta } from "./Delta";
import { SummaryPanel, type PanelMetric } from "./SummaryPanel";
import { AnimatedNumber } from "@/components/AnimatedNumber/AnimatedNumber";
import { formatCurrency } from "@/utils/utils";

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
  const savingsRate = realIncome > 0 ? Math.round((savings / realIncome) * 100) : null;

  const metric = (
    key: SummaryKey,
    label: string,
    value: number,
    prev: number,
    goodUp: boolean,
    hint: string,
    tone: PanelMetric["tone"],
    extra?: string,
  ): PanelMetric => ({
    key,
    label,
    value: <AnimatedNumber value={value} format={formatCurrency} />,
    tone,
    hint,
    sub: (
      <>
        {comparisonLabel && <Delta current={value} previous={prev} goodUp={goodUp} />}
        {extra && <span>{extra}</span>}
      </>
    ),
    ariaLabel: `${label}: ${formatCurrency(value)}. ${hint}. Show the transactions`,
    onClick: onOpen ? () => onOpen(key) : undefined,
  });

  return (
    <SummaryPanel
      metrics={[
        metric("net", "Net", net, prevNet, true, "Income minus spending", net >= 0 ? "pos" : "neg", "income minus spending"),
        metric("income", "Income", realIncome, prevRealIncome, true, "Paychecks and refunds", "pos"),
        metric("spent", "Spent", totalSpent, prevTotalSpent, false, "Spending, not counting transfers to savings", "neg"),
        metric(
          "savings",
          "Saved",
          savings,
          prevSavings,
          true,
          "Transfers to savings",
          "warn",
          savingsRate !== null ? `${savingsRate}% of income` : undefined,
        ),
      ]}
      footer={
        showYtd || comparisonLabel ? (
          <>
            {showYtd ? (
              <span>
                Year to date · Income <strong>{formatCurrency(ytdIncome)}</strong> · Spent <strong>{formatCurrency(ytdSpent)}</strong> · Net{" "}
                <strong>{formatCurrency(ytdNet)}</strong> · Saved <strong>{formatCurrency(ytdSavings)}</strong>
              </span>
            ) : (
              <span />
            )}
            {comparisonLabel && <span>Changes are {comparisonLabel}</span>}
          </>
        ) : undefined
      }
    />
  );
});
