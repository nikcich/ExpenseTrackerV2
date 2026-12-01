import type { CSSProperties, ReactNode } from "react";
import styles from "./SummaryPanel.module.scss";

export type PanelTone = "pos" | "neg" | "warn";

export type PanelMetric = {
  key: string;
  label: string;
  value: ReactNode;
  tone?: PanelTone;
  sub?: ReactNode;
  subTone?: PanelTone;
  hint?: string;
  ariaLabel?: string;
  onClick?: () => void;
};

export const PanelNote = ({ children }: { children: ReactNode }) => <span className={styles.note}>{children}</span>;

export const Chip = ({ tone, children }: { tone: "up" | "down" | "flat"; children: ReactNode }) => (
  <span className={`${styles.chip} ${tone === "up" ? styles.chipUp : tone === "down" ? styles.chipDown : styles.chipFlat}`}>
    {children}
  </span>
);

function Metric({ metric, hero }: { metric: PanelMetric; hero: boolean }) {
  const body = (
    <>
      <span className={styles.label}>{metric.label}</span>
      <span className={`${styles.value} ${hero ? styles.heroValue : ""} ${metric.tone ? styles[metric.tone] : ""}`}>{metric.value}</span>
      {metric.sub !== undefined && metric.sub !== null && (
        <span className={`${styles.sub} ${metric.subTone ? styles[metric.subTone] : ""}`}>{metric.sub}</span>
      )}
    </>
  );
  const className = `${styles.metric} ${hero ? styles.hero : ""}`;
  return metric.onClick ? (
    <button className={className} title={metric.hint} onClick={metric.onClick} aria-label={metric.ariaLabel}>
      {body}
    </button>
  ) : (
    <div className={className} title={metric.hint}>
      {body}
    </div>
  );
}

/**
 * A page's headline numbers in one calm panel: the first metric is the hero, the rest sit beside it as
 * columns (stacked under the hero on phones). Pass only what is worth showing; captions belong in `hint`.
 */
export function SummaryPanel({
  metrics,
  footer,
  ariaLabel = "Summary",
}: {
  metrics: PanelMetric[];
  footer?: ReactNode;
  ariaLabel?: string;
}) {
  if (metrics.length === 0) return null;
  const [hero, ...rest] = metrics;
  return (
    <section className={`${styles.panel} ${rest.length > 0 ? styles.hasStats : ""}`} aria-label={ariaLabel}>
      <div className={rest.length > 0 ? styles.main : styles.mainSingle}>
        <Metric metric={hero} hero />
        {rest.length > 0 && (
          <div className={styles.stats} style={{ "--cols": rest.length } as CSSProperties}>
            {rest.map((m) => (
              <Metric key={m.key} metric={m} hero={false} />
            ))}
          </div>
        )}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </section>
  );
}
