import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { instantBrushRange$, setInstantBrushRange, useImportHistory } from "@/store/store";
import { debounceTime, distinctUntilChanged } from "rxjs";
import { useExpenses, useIncome, useSavings } from "@/hooks/expenses";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { FiChevronLeft, FiChevronRight, FiMaximize2 } from "react-icons/fi";
import { useIsMobile } from "@/hooks/useIsMobile";
import styles from "./BrushScrubber.module.scss";

interface BrushScrubberProps {
  height?: number;
}

const MARGIN = { top: 6, right: 4, bottom: 20, left: 4 };
const FRACTION_START = 0.75;
const FRACTION_END = 1;
const ZOOM_FACTOR = 1.25;
const MIN_ZOOM_DAYS = 14;
const PAN_FRACTION = 0.3;
const DAILY_BINS_BELOW_DAYS = 120;
const LABEL_CHAR_PX = 6;
const LABEL_GAP_PX = 8;
const GRIP_WIDTH = 6;
const GRIP_HEIGHT = 18;
const DAY_MS = 1000 * 60 * 60 * 24;

const BAR_COLOR = "var(--fg-subtle)";
const ACCENT = "var(--accent-primary)";

function getISOWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + ((day === 0 ? -6 : 1) - day));
  d.setHours(0, 0, 0, 0);
  return d;
}

const weeklyImportDates = (raw: string[]): Date[] => {
  const byWeek = new Map<number, Date>();
  for (const d of raw) {
    const date = new Date(d);
    const key = getISOWeekStart(date).getTime();
    const existing = byWeek.get(key);
    if (!existing || date > existing) byWeek.set(key, date);
  }
  return [...byWeek.values()];
};

export const BrushScrubber: React.FC<BrushScrubberProps> = ({ height: requestedHeight = 72 }) => {
  const isMobile = useIsMobile();
  const height = isMobile ? Math.min(requestedHeight, 58) : requestedHeight;
  const svgRef = useRef<SVGSVGElement>(null);
  const viewDomainRef = useRef<[Date, Date] | null>(null);
  const [viewDomain, setViewDomain] = useState<[Date, Date] | null>(null);
  const [tick, setTick] = useState(0);

  const expenses = useExpenses();
  const income = useIncome();
  const savings = useSavings();
  const { importHistory } = useImportHistory();

  useEffect(() => {
    viewDomainRef.current = viewDomain;
  }, [viewDomain]);

  const allDates = useMemo(
    () => [...expenses, ...income, ...savings].map((e) => new Date(e.date)),
    [expenses, income, savings],
  );

  const snappedExtent = useMemo(() => {
    if (allDates.length === 0) return null;
    const [min, max] = d3.extent(allDates) as [Date, Date];
    return [d3.timeMonth.floor(min), d3.timeMonth.ceil(max)] as [Date, Date];
  }, [allDates]);

  useEffect(() => {
    if (!svgRef.current) return;
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, []);

  const width = useMemo(() => svgRef.current?.clientWidth ?? 0, [tick]);

  const isZoomed = viewDomain !== null;
  const zoomLevel = useMemo(() => {
    if (!viewDomain || !snappedExtent) return 1;
    const fullMs = snappedExtent[1].getTime() - snappedExtent[0].getTime();
    return fullMs / (viewDomain[1].getTime() - viewDomain[0].getTime());
  }, [viewDomain, snappedExtent]);

  const clampToExtent = useCallback(
    (start: number, end: number): [Date, Date] => {
      if (!snappedExtent) return [new Date(start), new Date(end)];
      const span = end - start;
      const min = snappedExtent[0].getTime();
      const max = snappedExtent[1].getTime();
      if (start < min) return [new Date(min), new Date(min + span)];
      if (end > max) return [new Date(max - span), new Date(max)];
      return [new Date(start), new Date(end)];
    },
    [snappedExtent],
  );

  const zoom = useCallback(
    (cursorX: number, zoomIn: boolean) => {
      if (!snappedExtent || width === 0) return;
      const innerWidth = width - MARGIN.left - MARGIN.right;
      const current = viewDomainRef.current ?? snappedExtent;
      const cursorDate = d3.scaleTime().domain(current).range([0, innerWidth]).invert(cursorX);

      const fullMs = snappedExtent[1].getTime() - snappedExtent[0].getTime();
      const currentMs = current[1].getTime() - current[0].getTime();
      const nextMs = zoomIn ? currentMs / ZOOM_FACTOR : currentMs * ZOOM_FACTOR;

      if (nextMs > fullMs) {
        setViewDomain(null);
        return;
      }
      if (nextMs / DAY_MS < MIN_ZOOM_DAYS) return;

      const frac = (cursorDate.getTime() - current[0].getTime()) / currentMs;
      const start = cursorDate.getTime() - nextMs * frac;
      setViewDomain(clampToExtent(start, start + nextMs));
    },
    [snappedExtent, width, clampToExtent],
  );

  const pan = useCallback(
    (direction: -1 | 1) => {
      const current = viewDomainRef.current;
      if (!current) return;
      const span = current[1].getTime() - current[0].getTime();
      const start = current[0].getTime() + span * PAN_FRACTION * direction;
      setViewDomain(clampToExtent(start, start + span));
    },
    [clampToExtent],
  );

  const resetZoom = useCallback(() => {
    setInstantBrushRange(undefined);
    setViewDomain(null);
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || width === 0) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.clientX - svg.getBoundingClientRect().left - MARGIN.left, e.deltaY < 0);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [width, zoom]);

  useEffect(() => {
    if (!svgRef.current || width === 0 || !snappedExtent) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const innerWidth = width - MARGIN.left - MARGIN.right;
    const chartHeight = height - MARGIN.top - MARGIN.bottom;
    const domain = viewDomain ?? snappedExtent;
    const xScale = d3.scaleTime().domain(domain).range([0, innerWidth]);
    const [domainStart, domainEnd] = domain;

    const spanDays = (domainEnd.getTime() - domainStart.getTime()) / DAY_MS;
    const interval = spanDays < DAILY_BINS_BELOW_DAYS ? d3.timeDay : d3.timeWeek;
    const bins = interval.range(interval.floor(domainStart), domainEnd);
    const counts = d3.rollup(
      allDates,
      (v) => v.length,
      (d) => interval.floor(d).getTime(),
    );
    const maxCount = d3.max(bins, (b) => counts.get(b.getTime()) ?? 0) || 1;
    const yScale = d3.scaleSqrt().domain([0, maxCount]).range([0, chartHeight]);

    const root = svg.append("g").attr("transform", `translate(${MARGIN.left},${MARGIN.top})`);

    root
      .append("line")
      .attr("x1", 0)
      .attr("x2", innerWidth)
      .attr("y1", chartHeight + 0.5)
      .attr("y2", chartHeight + 0.5)
      .style("stroke", "var(--border-color)");

    const bars = root
      .append("g")
      .selectAll<SVGRectElement, Date>("rect")
      .data(bins)
      .join("rect")
      .attr("x", (b) => xScale(b))
      .attr("width", (b) => {
        const w = xScale(interval.offset(b, 1)) - xScale(b);
        return Math.max(1, w > 3 ? w - 1 : w);
      })
      .attr("y", (b) => {
        const c = counts.get(b.getTime()) ?? 0;
        return chartHeight - (c > 0 ? Math.max(1.5, yScale(c)) : 0);
      })
      .attr("height", (b) => {
        const c = counts.get(b.getTime()) ?? 0;
        return c > 0 ? Math.max(1.5, yScale(c)) : 0;
      })
      .attr("rx", 1)
      .style("fill", BAR_COLOR)
      .style("fill-opacity", 0.35);

    const imports = weeklyImportDates(importHistory ?? []).filter((d) => d >= domainStart && d <= domainEnd);
    const importGroup = root.append("g").style("pointer-events", "none");
    importGroup
      .selectAll("line")
      .data(imports)
      .join("line")
      .attr("x1", (d) => xScale(d))
      .attr("x2", (d) => xScale(d))
      .attr("y1", 2)
      .attr("y2", chartHeight)
      .style("stroke", "var(--info)")
      .style("stroke-opacity", 0.35);
    importGroup
      .selectAll("circle")
      .data(imports)
      .join("circle")
      .attr("cx", (d) => xScale(d))
      .attr("cy", 2)
      .attr("r", 2)
      .style("fill", "var(--info)");

    const labelText = (m: Date) => d3.timeFormat(m.getMonth() === 0 ? "%b %Y" : "%b")(m);
    const months = d3.timeMonth.range(d3.timeMonth.ceil(domainStart), domainEnd);
    const taken: [number, number][] = [];
    const tryPlace = (m: Date): boolean => {
      const x0 = xScale(m);
      const x1 = x0 + labelText(m).length * LABEL_CHAR_PX;
      if (x1 > innerWidth) return false;
      if (taken.some(([a, b]) => x0 < b + LABEL_GAP_PX && x1 + LABEL_GAP_PX > a)) return false;
      taken.push([x0, x1]);
      return true;
    };
    const placed = new Set<number>();
    for (const m of months) if (m.getMonth() === 0 && tryPlace(m)) placed.add(m.getTime());
    for (const m of months) if (m.getMonth() !== 0 && tryPlace(m)) placed.add(m.getTime());
    const labelled = months.filter((m) => placed.has(m.getTime()));
    const axis = root.append("g").style("pointer-events", "none");
    axis
      .selectAll("line")
      .data(labelled)
      .join("line")
      .attr("x1", (m) => xScale(m))
      .attr("x2", (m) => xScale(m))
      .attr("y1", chartHeight)
      .attr("y2", chartHeight + 4)
      .style("stroke", "var(--border-color)");
    axis
      .selectAll("text")
      .data(labelled)
      .join("text")
      .attr("x", (m) => xScale(m) + 3)
      .attr("y", chartHeight + 14)
      .style("font-size", "10px")
      .style("fill", "var(--fg-subtle)")
      .style("font-weight", (m) => (m.getMonth() === 0 ? 600 : 400))
      .text(labelText);

    const brushG = root.append("g");
    const grips = root
      .append("g")
      .style("pointer-events", "none")
      .selectAll<SVGRectElement, number>("rect")
      .data([0, 1])
      .join("rect")
      .attr("width", GRIP_WIDTH)
      .attr("height", GRIP_HEIGHT)
      .attr("y", (chartHeight - GRIP_HEIGHT) / 2)
      .attr("rx", GRIP_WIDTH / 2)
      .style("fill", ACCENT)
      .style("display", "none");

    let edgeVisible: [boolean, boolean] = [true, true];
    let offscreen: [number | null, number | null] = [null, null];

    const paint = (selection: [number, number] | null) => {
      bars
        .style("fill", (b) => {
          if (!selection) return BAR_COLOR;
          const x = xScale(b);
          return x >= selection[0] - 0.5 && x < selection[1] ? ACCENT : BAR_COLOR;
        })
        .style("fill-opacity", (b) => {
          if (!selection) return 0.35;
          const x = xScale(b);
          return x >= selection[0] - 0.5 && x < selection[1] ? 0.85 : 0.25;
        });
      grips
        .style("display", (i) => (selection && edgeVisible[i] ? "inline" : "none"))
        .attr("x", (i) => (selection ? selection[i] - GRIP_WIDTH / 2 : 0));
    };

    const brush = d3
      .brushX()
      .extent([
        [0, 0],
        [innerWidth, chartHeight],
      ])
      .handleSize(14)
      .on("brush", ({ selection, sourceEvent }) => {
        if (sourceEvent) edgeVisible = [true, true];
        paint(selection as [number, number] | null);
      })
      .on("start end", ({ selection, sourceEvent }) => {
        paint(selection as [number, number] | null);
        if (!selection || !sourceEvent) return;
        const [x0, x1] = selection as [number, number];
        const st = offscreen[0] !== null && x0 <= 0.5 ? offscreen[0] : xScale.invert(x0).getTime();
        const en = offscreen[1] !== null && x1 >= innerWidth - 0.5 ? offscreen[1] : xScale.invert(x1).getTime();
        const current = instantBrushRange$.getValue();
        if (current && current[0] === st && current[1] === en) return;
        if (Math.abs((en - st) / DAY_MS) < 1) return;
        if (!Number.isNaN(st) && !Number.isNaN(en)) instantBrushRange$.next([st, en]);
      });

    brushG
      .call(brush)
      .on("dblclick", () => enableOverlay(Overlay.DateRangeModal));
    brushG
      .select(".selection")
      .attr("rx", 4)
      .style("fill", ACCENT)
      .style("fill-opacity", 0.1)
      .style("stroke", ACCENT)
      .style("stroke-opacity", 0.5);
    brushG.select(".overlay").style("cursor", "crosshair");

    const moveBrush = (range: [number, number]) => {
      if (Number.isNaN(range[0]) || Number.isNaN(range[1])) return;
      const x0 = Math.max(0, Math.min(innerWidth, xScale(new Date(range[0]))));
      const x1 = Math.max(0, Math.min(innerWidth, xScale(new Date(range[1]))));
      const startHidden = range[0] < domainStart.getTime();
      const endHidden = range[1] > domainEnd.getTime();
      edgeVisible = [!startHidden, !endHidden];
      offscreen = [startHidden ? range[0] : null, endHidden ? range[1] : null];
      brushG.call(brush.move as never, x1 - x0 < 1 ? null : [x0, x1]);
    };

    const initial = instantBrushRange$.getValue();
    if (initial) {
      moveBrush(initial);
    } else {
      const s = domainStart.getTime();
      const span = domainEnd.getTime() - s;
      const range: [number, number] = [s + span * FRACTION_START, s + span * FRACTION_END];
      instantBrushRange$.next(range);
      moveBrush(range);
    }

    const sub = instantBrushRange$
      .pipe(
        debounceTime(300),
        distinctUntilChanged((prev, curr) => !!prev && !!curr && prev[0] === curr[0] && prev[1] === curr[1]),
      )
      .subscribe((range) => {
        if (range) moveBrush(range);
        else setViewDomain(null);
      });

    return () => sub.unsubscribe();
  }, [allDates, importHistory, width, height, viewDomain, snappedExtent]);

  const isEmpty = snappedExtent === null;

  return (
    <div className={`${styles.scrubber} ${isEmpty ? styles.empty : ""}`} aria-hidden={isEmpty}>
      {isZoomed && (
        <button className={styles.panBtn} onClick={() => pan(-1)} aria-label="Earlier">
          <FiChevronLeft />
        </button>
      )}
      <div className={styles.chart}>
        <svg ref={svgRef} height={height} className={styles.svg} />
        {isZoomed && (
          <button className={styles.zoomPill} onClick={resetZoom} title="Zoom out to all dates">
            <FiMaximize2 />
            {zoomLevel.toFixed(1)}×
          </button>
        )}
      </div>
      {isZoomed && (
        <button className={styles.panBtn} onClick={() => pan(1)} aria-label="Later">
          <FiChevronRight />
        </button>
      )}
    </div>
  );
};
