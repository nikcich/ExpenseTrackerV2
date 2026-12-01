import { useMemo, useState } from "react";
import { ChartCard } from "./ChartCard";
import { ChartOpenPayload } from "./StackedBarChart";
import { BreakdownToggle, Breakdown } from "./BreakdownToggle";
import { colorForName } from "@/utils/colors";
import { formatCurrency } from "@/utils/utils";
import { useIntro } from "@/hooks/useIntro";
import { FiChevronRight } from "react-icons/fi";
import styles from "./AverageSpendingCard.module.scss";

type Datum = string | number | Date | null;

type Data = {
  x: Datum[];
  y: Datum[];
  name: string;
  type: "bar";
};

export function AverageSpendingCard({
  traces,
  groupTraces,
  onOpen,
}: {
  traces: Data[];
  groupTraces?: Data[];
  onOpen?: (payload: ChartOpenPayload) => void;
}) {
  const [breakdown, setBreakdown] = useState<Breakdown>("GROUPS");
  const entering = useIntro();
  const field: ChartOpenPayload["field"] = breakdown === "GROUPS" ? "group" : "tags";
  const source = breakdown === "GROUPS" && groupTraces ? groupTraces : traces;

  const rows = useMemo(() => {
    const list = source
      .map((t) => ({ name: t.name, value: Number(t.y[0]) || 0, period: String(t.x[0] ?? "") }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
    const total = list.reduce((s, r) => s + r.value, 0);
    return list.map((r) => ({ ...r, share: total > 0 ? r.value / total : 0 }));
  }, [source]);
  const max = rows[0]?.value ?? 1;

  return (
    <ChartCard
      plain
      toolbar={groupTraces ? <BreakdownToggle value={breakdown} onChange={setBreakdown} /> : undefined}
    >
      <div className={`${styles.list} ${entering ? styles.entering : ""}`}>
        {rows.map((r, i) => {
          const content = (
            <>
              <span className={styles.name}>
                <span className={styles.dot} style={{ background: colorForName(r.name) }} />
                {r.name}
              </span>
              <span className={styles.track}>
                <span
                  className={styles.bar}
                  style={{ width: `${(r.value / max) * 100}%`, background: colorForName(r.name), animationDelay: `${i * 0.03}s` }}
                />
              </span>
              <span className={styles.value}>
                {formatCurrency(r.value)}
                <span className={styles.unit}>/mo</span>
              </span>
              <span className={styles.share}>{Math.round(r.share * 100)}%</span>
              {onOpen && <FiChevronRight className={styles.chevron} aria-hidden />}
            </>
          );
          return onOpen ? (
            <button
              key={r.name}
              type="button"
              className={`${styles.row} ${styles.clickable}`}
              onClick={() => onOpen({ category: r.name, period: r.period, field })}
            >
              {content}
            </button>
          ) : (
            <div key={r.name} className={styles.row}>
              {content}
            </div>
          );
        })}
      </div>
    </ChartCard>
  );
}
