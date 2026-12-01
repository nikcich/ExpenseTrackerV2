import { memo, useMemo, useState, type ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import {
  line as d3line,
  curveLinear,
  curveStep,
  curveStepAfter,
  curveStepBefore,
} from "d3-shape";
import styles from "./ChartPrimitives.module.scss";
import { ChartShell, ValueAxis, type LegendEntry, type Margin } from "./ChartPrimitives";
import { catBandTick, tickRotation } from "./chartScaleUtils";
import { formatTooltipMoney, TooltipTitle, TooltipRow } from "./ChartTooltip";

type Datum = string | number | Date | null;

interface LineChartProps<T extends Datum> {
  x: T[];
  barCharts: LineChartItem[];
  horizontal?: boolean;
  legend?: boolean;
  legendDirection?: "v" | "h";
  legendAlign?: "start" | "center";
  lineShape?: "linear" | "hv" | "vh" | "hvh" | "vhv";
  tooltipValueFormat?: (value: number) => string;
  axisValueFormat?: (value: number) => string;
}

interface LineChartItem {
  name: string;
  y: (number | null)[];
  color: string;
  dashed?: boolean;
}

export const LineChart = memo(function LineChart<T extends Datum>({
  x,
  barCharts,
  horizontal = false,
  legend = true,
  legendDirection = "h",
  legendAlign = "start",
  lineShape = "linear",
  tooltipValueFormat = formatTooltipMoney,
  axisValueFormat,
}: LineChartProps<T>) {
  const margin: Margin = {
    top: 16,
    right: 20,
    bottom: 44,
    left: 45,
  };

  const legendItems: LegendEntry[] = useMemo(
    () => barCharts.map((c) => ({ name: c.name, color: c.color, dashed: c.dashed })),
    [barCharts]
  );

  return (
    <ChartShell
      legend={legend}
      legendDirection={legendDirection}
      legendItems={legendItems}
      legendSwatch="line"
      legendAlign={legendAlign}
      margin={margin}
      hasData={barCharts.length > 0}
    >
      {({ innerWidth, innerHeight, margin: m, show, hide }) => (
        <Graph
          innerWidth={innerWidth}
          innerHeight={innerHeight}
          margin={m}
          x={x}
          data={barCharts}
          horizontal={horizontal}
          lineShape={lineShape}
          onShow={show}
          onHide={hide}
          tooltipValueFormat={tooltipValueFormat}
          axisValueFormat={axisValueFormat}
        />
      )}
    </ChartShell>
  );
});

function Graph<T extends Datum>({
  innerWidth,
  innerHeight,
  margin,
  x,
  data,
  horizontal,
  lineShape,
  onShow,
  onHide,
  tooltipValueFormat,
  axisValueFormat,
}: {
  innerWidth: number;
  innerHeight: number;
  margin: Margin;
  x: T[];
  data: LineChartItem[];
  horizontal: boolean;
  lineShape: "linear" | "hv" | "vh" | "hvh" | "vhv";
  onShow: (px: number, py: number, content: ReactNode) => void;
  onHide: () => void;
  tooltipValueFormat: (value: number) => string;
  axisValueFormat?: (value: number) => string;
}) {
  const plotX = margin.left;
  const plotY = margin.top;
  const plotW = innerWidth;
  const plotH = innerHeight;

  const labels = x.map((d) => String(d));

  const catScale = useMemo(
    () => scaleBand<string>().domain(labels).range([0, plotW]).padding(0.3),
    [labels, plotW]
  );

  const allValues = useMemo(
    () => data.flatMap((c) => c.y.filter((v): v is number => v != null)),
    [data]
  );
  const maxVal = Math.max(0, ...allValues);
  const valScale = useMemo(
    () =>
      scaleLinear()
        .domain([0, maxVal])
        .nice()
        .range([plotY + plotH, plotY]),
    [maxVal, plotY, plotH]
  );

  const curve = useMemo(() => {
    switch (lineShape) {
      case "hv":
        return curveStepAfter;
      case "vh":
        return curveStepBefore;
      case "hvh":
      case "vhv":
        return curveStep;
      default:
        return curveLinear;
    }
  }, [lineShape]);

  const lineGen = useMemo(
    () =>
      d3line<number | null>()
        .defined((v) => v != null)
        .x((_, i) => plotX + (catScale(labels[i]) ?? 0) + catScale.bandwidth() / 2)
        .y((v) => valScale(v as number))
        .curve(curve),
    [catScale, labels, plotX, valScale, curve]
  );

  const yTicks = useMemo(() => valScale.ticks(5), [valScale]);
  const xTicks = useMemo(
    () => catScale.domain().filter((_, i) => catBandTick(i, labels.length, innerWidth)),
    [catScale, labels.length, innerWidth]
  );
  const rotation = horizontal ? 0 : tickRotation(xTicks, innerWidth / Math.max(1, xTicks.length));
  const [active, setActive] = useState<number | null>(null);
  const xAt = (i: number) => plotX + (catScale(labels[i]) ?? 0) + catScale.bandwidth() / 2;

  const nearestIndex = (clientX: number, rect: DOMRect) => {
    const px = ((clientX - rect.left) / rect.width) * (plotW + margin.left + margin.right);
    let best = 0;
    for (let i = 1; i < labels.length; i++) {
      if (Math.abs(xAt(i) - px) < Math.abs(xAt(best) - px)) best = i;
    }
    return best;
  };

  return (
    <>
      <ValueAxis
        ticks={yTicks}
        valScale={valScale}
        plotX={plotX}
        plotY={plotY}
        plotW={plotW}
        plotH={plotH}
        format={axisValueFormat}
      />

      {xTicks.map((label) => {
        const cx = plotX + (catScale(label) ?? 0) + catScale.bandwidth() / 2;
        if (horizontal) {
          const cy = plotY + (catScale(label) ?? 0) + catScale.bandwidth() / 2;
          return (
            <text
              key={label}
              className={styles.axisText}
              x={plotX - 8}
              y={cy + 3}
              textAnchor="end"
            >
              {label}
            </text>
          );
        }
        const cy = plotY + plotH;
        return (
          <text
            key={label}
            className={styles.axisText}
            x={cx}
            y={cy + 18}
            textAnchor={rotation ? "end" : "middle"}
            transform={rotation ? `rotate(${rotation} ${cx} ${cy + 18})` : undefined}
          >
            {label}
          </text>
        );
      })}

      {data.map((series) => {
        const path = lineGen(series.y);
        return (
          <path
            key={series.name}
            d={path ?? ""}
            fill="none"
            stroke={series.color}
            strokeWidth={2.25}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={series.dashed ? "5 5" : undefined}
          />
        );
      })}

      {active !== null && labels[active] !== undefined && (
        <g pointerEvents="none">
          <line
            className={styles.crosshair}
            x1={xAt(active)}
            x2={xAt(active)}
            y1={plotY}
            y2={plotY + plotH}
          />
          {data.map((series) => {
            const v = series.y[active];
            if (v == null) return null;
            return (
              <circle
                key={series.name}
                cx={xAt(active)}
                cy={valScale(v)}
                r={4}
                style={{ fill: series.color, stroke: "var(--bg-base)", strokeWidth: 2 }}
              />
            );
          })}
        </g>
      )}

      <rect
        x={plotX}
        y={plotY}
        width={plotW}
        height={plotH}
        fill="transparent"
        onMouseMove={(e) => {
          const svg = (e.currentTarget as SVGRectElement).ownerSVGElement;
          if (!svg || labels.length === 0) return;
          const i = nearestIndex(e.clientX, svg.getBoundingClientRect());
          setActive(i);
          const rows = data.filter((series) => series.y[i] != null);
          onShow(
            e.clientX,
            e.clientY,
            <>
              <TooltipTitle>{String(x[i])}</TooltipTitle>
              {rows.map((series) => (
                <TooltipRow
                  key={series.name}
                  color={series.color}
                  label={series.name}
                  value={tooltipValueFormat(series.y[i] as number)}
                />
              ))}
            </>
          );
        }}
        onMouseLeave={() => {
          setActive(null);
          onHide();
        }}
      />
    </>
  );
}
