import { formatPercent } from "@/utils/utils";
import { Chip } from "@/components/SummaryPanel/SummaryPanel";
import styles from "./Overview.module.scss";

export function Delta({
  current,
  previous,
  goodUp,
  chip = false,
}: {
  current: number;
  previous: number;
  goodUp: boolean;
  chip?: boolean;
}) {
  if (previous === 0) {
    if (current === 0 || chip) return null;
    return <span className={styles.delta}>—</span>;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Math.round(pct);
  if (rounded === 0) return chip ? <Chip tone="flat">no change</Chip> : <span className={styles.delta}>0%</span>;
  const isUp = current > previous;
  const good = isUp === goodUp;
  if (chip) {
    return (
      <Chip tone={good ? "up" : "down"}>
        {isUp ? "↑" : "↓"} {formatPercent(Math.abs(pct))}
      </Chip>
    );
  }
  const cls = good ? styles.deltaUp : styles.deltaDown;
  return (
    <span className={cls}>
      <span className={styles.deltaArrow}>{isUp ? "↑" : "↓"}</span>
      <span>{formatPercent(Math.abs(pct))}</span>
    </span>
  );
}
