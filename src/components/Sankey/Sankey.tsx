import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import styles from "./Sankey.module.scss";
import { useElementSize } from "@/hooks/useElementSize";
import { useChartTooltip, ChartTooltip, TooltipTitle, TooltipRow } from "@/components/charts/ChartTooltip";
import { formatCurrency } from "@/utils/utils";

export type SankeyNode = {
  id: string;
  label: string;
  color?: string;
  x?: number;
};

export type SankeyLink = {
  source: string;
  target: string;
  value: number;
};

export type SankeyData = {
  nodes: SankeyNode[];
  links: SankeyLink[];
};

const NODE_WIDTH = 10;
const NODE_GAP = 18;
const LABEL_SPACE = 190;
const LABEL_PAD = 8;
const LINE_HEIGHT = 17;
const TWO_LINE_PITCH = 34;
const MAX_LABEL_CHARS = 24;
const MARGIN = { top: 12, bottom: 12, left: 0 };
const FALLBACK_COLOR = "#6B7280";

type LaidNode = SankeyNode & {
  col: number;
  value: number;
  x0: number;
  y0: number;
  h: number;
};

type LaidLink = SankeyLink & {
  index: number;
  sy: number;
  ty: number;
  w: number;
};

type Hover = { kind: "node"; id: string } | { kind: "link"; index: number } | null;

const truncate = (s: string) => (s.length > MAX_LABEL_CHARS ? `${s.slice(0, MAX_LABEL_CHARS - 1)}…` : s);

export const Sankey = ({ data }: { data: SankeyData }) => {
  const plotRef = useRef<HTMLDivElement | null>(null);
  const size = useElementSize(plotRef);
  const { containerRef, tip, show, hide } = useChartTooltip();

  return (
    <div className={styles.container}>
      <div
        className={styles.plotContainer}
        ref={(el) => {
          plotRef.current = el;
          containerRef.current = el;
        }}
      >
        {size.width > 0 && size.height > 0 && (
          <svg className={styles.svg} viewBox={`0 0 ${size.width} ${size.height}`}>
            <Diagram data={data} width={size.width} height={size.height} onShow={show} onHide={hide} />
          </svg>
        )}
        <ChartTooltip tip={tip} />
      </div>
    </div>
  );
};

function layout(data: SankeyData, width: number, height: number) {
  const inflow = new Map<string, number>();
  const outflow = new Map<string, number>();
  for (const l of data.links) {
    const v = Math.max(0, l.value);
    outflow.set(l.source, (outflow.get(l.source) ?? 0) + v);
    inflow.set(l.target, (inflow.get(l.target) ?? 0) + v);
  }

  const colKeys = [...new Set(data.nodes.map((n) => n.x ?? 0))].sort((a, b) => a - b);
  const columns = colKeys.map((key) => data.nodes.filter((n) => (n.x ?? 0) === key));
  const lastCol = columns.length - 1;

  const plotH = height - MARGIN.top - MARGIN.bottom;
  const plotW = Math.max(0, width - MARGIN.left - LABEL_SPACE - NODE_WIDTH);
  const valueOf = (id: string) => Math.max(inflow.get(id) ?? 0, outflow.get(id) ?? 0);

  const scale = Math.min(
    ...columns.map((col) => {
      const total = col.reduce((s, n) => s + valueOf(n.id), 0);
      const room = plotH - NODE_GAP * (col.length - 1);
      return total > 0 ? Math.max(0, room) / total : Infinity;
    }),
  );
  const k = Number.isFinite(scale) ? scale : 0;

  const nodes: LaidNode[] = [];
  columns.forEach((col, ci) => {
    const x0 = MARGIN.left + (lastCol > 0 ? (ci / lastCol) * plotW : 0);
    const heights = col.map((n) => Math.max(2, valueOf(n.id) * k));
    const extent = heights.reduce((s, h) => s + h, 0) + NODE_GAP * (col.length - 1);
    let y = MARGIN.top + Math.max(0, (plotH - extent) / 2);
    col.forEach((n, i) => {
      nodes.push({ ...n, col: ci, value: valueOf(n.id), x0, y0: y, h: heights[i] });
      y += heights[i] + NODE_GAP;
    });
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const centre = (id: string) => {
    const n = byId.get(id);
    return n ? n.y0 + n.h / 2 : 0;
  };

  const sy = new Map<number, number>();
  const ty = new Map<number, number>();
  for (const n of nodes) {
    const outs = data.links
      .map((l, index) => ({ l, index }))
      .filter(({ l }) => l.source === n.id)
      .sort((a, b) => centre(a.l.target) - centre(b.l.target));
    const outTotal = outs.reduce((s, { l }) => s + Math.max(0, l.value) * k, 0);
    let cursor = n.y0 + Math.max(0, (n.h - outTotal) / 2);
    for (const { l, index } of outs) {
      sy.set(index, cursor);
      cursor += Math.max(0, l.value) * k;
    }

    const ins = data.links
      .map((l, index) => ({ l, index }))
      .filter(({ l }) => l.target === n.id)
      .sort((a, b) => centre(a.l.source) - centre(b.l.source));
    const inTotal = ins.reduce((s, { l }) => s + Math.max(0, l.value) * k, 0);
    cursor = n.y0 + Math.max(0, (n.h - inTotal) / 2);
    for (const { l, index } of ins) {
      ty.set(index, cursor);
      cursor += Math.max(0, l.value) * k;
    }
  }

  const links: LaidLink[] = data.links
    .map((l, index) => ({ ...l, index, sy: sy.get(index) ?? 0, ty: ty.get(index) ?? 0, w: Math.max(0, l.value) * k }))
    .filter((l) => byId.has(l.source) && byId.has(l.target) && l.w > 0);

  return { nodes, links, byId, lastCol };
}

type LabelSpot = { y: number; twoLines: boolean };

function labelPositions(nodes: LaidNode[], height: number): Map<string, LabelSpot> {
  const out = new Map<string, LabelSpot>();
  const cols = new Map<number, LaidNode[]>();
  for (const n of nodes) cols.set(n.col, [...(cols.get(n.col) ?? []), n]);
  for (const col of cols.values()) {
    const centres = col.map((n) => n.y0 + n.h / 2);
    const twoLines = centres.every((c, i) => i === 0 || c - centres[i - 1] >= TWO_LINE_PITCH);
    const pitch = twoLines ? TWO_LINE_PITCH : LINE_HEIGHT;
    const ys = [...centres];
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + pitch);
    const overflow = ys[ys.length - 1] - (height - pitch / 2);
    if (overflow > 0) {
      ys[ys.length - 1] -= overflow;
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - pitch);
    }
    col.forEach((n, i) => out.set(n.id, { y: ys[i], twoLines }));
  }
  return out;
}

function ribbon(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const mx = (x0 + x1) / 2;
  return [
    `M ${x0} ${y0}`,
    `C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`,
    `L ${x1} ${y1 + w}`,
    `C ${mx} ${y1 + w}, ${mx} ${y0 + w}, ${x0} ${y0 + w}`,
    "Z",
  ].join(" ");
}

function Diagram({
  data,
  width,
  height,
  onShow,
  onHide,
}: {
  data: SankeyData;
  width: number;
  height: number;
  onShow: (px: number, py: number, content: ReactNode) => void;
  onHide: () => void;
}) {
  const gradientPrefix = useId().replace(/:/g, "");
  const [hover, setHover] = useState<Hover>(null);
  const { nodes, links, byId } = useMemo(() => layout(data, width, height), [data, width, height]);
  const labelYs = useMemo(() => labelPositions(nodes, height), [nodes, height]);

  const colorOf = (id: string) => byId.get(id)?.color ?? FALLBACK_COLOR;

  const linkActive = (l: LaidLink) =>
    hover === null ||
    (hover.kind === "link" && hover.index === l.index) ||
    (hover.kind === "node" && (hover.id === l.source || hover.id === l.target));
  const nodeActive = (n: LaidNode) =>
    hover === null ||
    (hover.kind === "node" && hover.id === n.id) ||
    (hover.kind === "link" && links.some((l) => l.index === hover.index && (l.source === n.id || l.target === n.id)));

  const leave = () => {
    setHover(null);
    onHide();
  };

  return (
    <g onMouseLeave={leave}>
      <defs>
        {links.map((l) => (
          <linearGradient
            key={l.index}
            id={`${gradientPrefix}-${l.index}`}
            gradientUnits="userSpaceOnUse"
            x1={byId.get(l.source)!.x0 + NODE_WIDTH}
            x2={byId.get(l.target)!.x0}
          >
            <stop offset="0%" style={{ stopColor: colorOf(l.source) }} />
            <stop offset="100%" style={{ stopColor: colorOf(l.target) }} />
          </linearGradient>
        ))}
      </defs>

      {links.map((l) => {
        const src = byId.get(l.source)!;
        const tgt = byId.get(l.target)!;
        const active = linkActive(l);
        const focused = hover !== null && active;
        const share = src.value > 0 ? Math.round((l.value / src.value) * 100) : 0;
        return (
          <path
            key={l.index}
            className={styles.link}
            d={ribbon(src.x0 + NODE_WIDTH, l.sy, tgt.x0, l.ty, l.w)}
            style={{ fill: `url(#${gradientPrefix}-${l.index})`, opacity: focused ? 0.6 : active ? 0.32 : 0.1 }}
            onMouseEnter={() => setHover({ kind: "link", index: l.index })}
            onMouseMove={(e) =>
              onShow(
                e.clientX,
                e.clientY,
                <>
                  <TooltipTitle>
                    {src.label} → {tgt.label}
                  </TooltipTitle>
                  <TooltipRow color={colorOf(l.target)} label="Amount" value={formatCurrency(l.value)} />
                  <TooltipRow label={`Share of ${src.label.toLowerCase()}`} value={`${share}%`} />
                </>,
              )
            }
          />
        );
      })}

      {nodes.map((n) => {
        const active = nodeActive(n);
        const spot = labelYs.get(n.id);
        const labelY = spot?.y ?? n.y0 + n.h / 2;
        const twoLines = spot?.twoLines ?? false;
        const labelX = n.x0 + NODE_WIDTH + LABEL_PAD;
        const name = truncate(n.label);
        const value = formatCurrency(n.value);
        return (
          <g
            key={n.id}
            className={styles.node}
            style={{ opacity: active ? 1 : 0.35 }}
            onMouseEnter={() => setHover({ kind: "node", id: n.id })}
            onMouseMove={(e) =>
              onShow(
                e.clientX,
                e.clientY,
                <>
                  <TooltipTitle>{n.label}</TooltipTitle>
                  <TooltipRow color={n.color} label="Total" value={formatCurrency(n.value)} />
                </>,
              )
            }
          >
            <rect x={n.x0} y={n.y0} width={NODE_WIDTH} height={n.h} rx={2} style={{ fill: colorOf(n.id) }} />
            {twoLines ? (
              <text x={labelX} y={labelY} className={styles.label}>
                <tspan x={labelX} dy="-0.25em" className={styles.labelName} style={{ fontSize: 13 }}>
                  {name}
                </tspan>
                <tspan x={labelX} dy="1.3em" className={styles.labelValue} style={{ fontSize: 12 }}>
                  {value}
                </tspan>
              </text>
            ) : (
              <text x={labelX} y={labelY} dy="0.35em" className={styles.label}>
                <tspan className={styles.labelName} style={{ fontSize: 12 }}>
                  {name}
                </tspan>
                <tspan className={styles.labelValue} style={{ fontSize: 12 }} dx="0.45em">
                  {value}
                </tspan>
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
