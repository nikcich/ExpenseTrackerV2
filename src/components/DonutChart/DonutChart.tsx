import { memo, useId, useMemo, useState } from "react";
import * as d3 from "d3";
import { formatCurrency } from "@/utils/utils";
import { colorForName } from "@/utils/colors";
import { useIntro } from "@/hooks/useIntro";
import styles from "./DonutChart.module.scss";

const VB = 200;
const VB_RADIUS = VB / 2;
const THICKNESS = 40;
const INNER_R = VB_RADIUS - THICKNESS;
const MAX_SLICES = 8;

type Category = { name: string; amount: number };

const centerValueSize = (text: string) => (text.length <= 7 ? 24 : text.length <= 9 ? 19 : 15);

const CategoryChange = ({ amount, previous }: { amount: number; previous: number | undefined }) => {
  if (previous === undefined) return null;
  if (previous <= 0) return amount > 0 ? <span className={styles.legendNew}>new</span> : null;
  const pct = ((amount - previous) / previous) * 100;
  const rounded = Math.round(pct);
  if (rounded === 0) return <span className={styles.legendSame}>0%</span>;
  const isUp = amount > previous;
  return (
    <span className={isUp ? styles.deltaDown : styles.deltaUp} title={`${formatCurrency(previous)} before`}>
      <span className={styles.deltaArrow}>{isUp ? "↑" : "↓"}</span>
      {Math.abs(rounded)}%
    </span>
  );
};

export const DonutChart = memo(function DonutChart({
  categories,
  totalSpent,
  previous,
  onOpen,
}: {
  categories: Category[];
  totalSpent: number;
  previous?: Map<string, number> | null;
  onOpen?: (name: string) => void;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const intro = useIntro();
  const maskId = `donut-reveal-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const isDimmed = (i: number) => hoveredIndex !== null && hoveredIndex !== i;

  const rows = useMemo(() => {
    const top = categories.slice(0, MAX_SLICES);
    const rest = categories.slice(MAX_SLICES);
    const before = (name: string) => (previous ? (previous.get(name) ?? 0) : undefined);
    if (rest.length === 0) return top.map((c) => ({ ...c, previous: before(c.name) }));
    return [
      ...top.map((c) => ({ ...c, previous: before(c.name) })),
      {
        name: "Other",
        amount: rest.reduce((s, c) => s + c.amount, 0),
        previous: previous ? rest.reduce((s, c) => s + (previous.get(c.name) ?? 0), 0) : undefined,
      },
    ];
  }, [categories, previous]);

  const pieData = useMemo(() => {
    if (rows.length === 0) return [];
    return d3
      .pie<{ name: string; amount: number }>()
      .sort(null)
      .padAngle(rows.length > 1 ? 0.012 : 0)
      .value((d) => d.amount)(rows);
  }, [rows]);

  const arcPath = useMemo(() => {
    const arcGen = d3.arc<d3.PieArcDatum<{ name: string; amount: number }>>().innerRadius(INNER_R).outerRadius(VB_RADIUS);
    return pieData.map((d) => arcGen(d));
  }, [pieData]);

  const hovered = hoveredIndex !== null ? rows[hoveredIndex] : null;
  const centerLabel = hovered ? (hovered.name.length > 15 ? `${hovered.name.slice(0, 14)}…` : hovered.name) : "Spent";
  const centerValue = formatCurrency(hovered ? hovered.amount : totalSpent);

  return (
    <div className={`${styles.donutContainer} ${intro ? styles.intro : ""}`}>
      <svg viewBox={`0 0 ${VB} ${VB}`} className={styles.donutSvg} onMouseLeave={() => setHoveredIndex(null)} role="img" aria-label="Spending by category">
        {pieData.length === 0 ? (
          <circle
            cx={VB_RADIUS}
            cy={VB_RADIUS}
            r={VB_RADIUS - THICKNESS / 2}
            fill="none"
            stroke="var(--border-color)"
            strokeWidth={THICKNESS}
          />
        ) : (
          <g mask={`url(#${maskId})`}>
          <g transform={`translate(${VB_RADIUS},${VB_RADIUS})`}>
            {pieData.map((d, i) => (
              <path
                key={d.data.name}
                d={arcPath[i] || ""}
                fill={colorForName(d.data.name)}
                stroke="none"
                opacity={isDimmed(i) ? 0.2 : 1}
                onMouseEnter={() => setHoveredIndex(i)}
                onClick={() => onOpen?.(d.data.name)}
                style={{ cursor: "pointer", transition: "opacity 0.15s ease" }}
              />
            ))}
          </g>
          </g>
        )}
        <defs>
          <mask id={maskId}>
            <circle
              className={styles.donutSweep}
              cx={VB_RADIUS}
              cy={VB_RADIUS}
              r={(INNER_R + VB_RADIUS) / 2}
              fill="none"
              stroke="white"
              strokeWidth={THICKNESS + 8}
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={0}
              transform={`rotate(-90 ${VB_RADIUS} ${VB_RADIUS})`}
            />
          </mask>
        </defs>
        <text
          x={VB_RADIUS}
          y={VB_RADIUS - 8}
          textAnchor="middle"
          style={{ fontSize: 11, fill: "var(--fg-subtle)", pointerEvents: "none" }}
        >
          {centerLabel}
        </text>
        <text
          x={VB_RADIUS}
          y={VB_RADIUS + 18}
          textAnchor="middle"
          style={{ fontSize: centerValueSize(centerValue), fontWeight: 700, fill: "var(--fg-default)", pointerEvents: "none" }}
        >
          {centerValue}
        </text>
      </svg>
      <div className={styles.legendList} onMouseLeave={() => setHoveredIndex(null)}>
        {rows.map((row, i) => {
          const pct = totalSpent > 0 ? (row.amount / totalSpent) * 100 : 0;
          const color = colorForName(row.name);
          return (
            <button
              key={row.name}
              className={styles.legendRow}
              onMouseEnter={() => setHoveredIndex(i)}
              onFocus={() => setHoveredIndex(i)}
              onBlur={() => setHoveredIndex(null)}
              onClick={() => onOpen?.(row.name)}
              style={{ opacity: isDimmed(i) ? 0.4 : 1 }}
            >
              <span className={styles.legendLabel}>
                <span className={styles.legendSwatch} style={{ background: color }} />
                <span className={styles.legendName}>{row.name}</span>
              </span>
              <span className={styles.legendAmount}>
                {formatCurrency(row.amount)}
                <span className={styles.legendPct}>{Math.round(pct)}%</span>
              </span>
              <span className={styles.legendChange}>
                <CategoryChange amount={row.amount} previous={row.previous} />
              </span>
              <span className={styles.legendBar} aria-hidden>
                <span style={{ width: `${Math.max(pct, 1)}%`, background: color, ["--i" as string]: i }} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});
