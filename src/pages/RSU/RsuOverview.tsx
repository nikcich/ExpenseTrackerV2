import { useMemo } from "react";
import { SegmentGroup } from "@chakra-ui/react";
import type { Grant, RsuSettlement, Stock } from "@/types/types";
import { formatShortDate } from "@/utils/utils";
import { settlementNetShares } from "@/utils/rsu-forecast";
import { LineChart } from "@/components/charts/LineChart";
import { StackedBarChart } from "@/components/charts/StackedBarChart";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { SummaryPanel, Chip } from "@/components/SummaryPanel/SummaryPanel";
import { EntityTable } from "./EntityTable";
import {
  formatRsuMoney,
  formatRsuAxisValue,
  type ForecastChartData,
  type ShareValueSummary,
  type StockAppreciationRow,
  type TotalValueRow,
  type ValueTimeline,
} from "./rsuPageUtils";
import styles from "./RSU.module.scss";
import { AnimatedNumber } from "@/components/AnimatedNumber/AnimatedNumber";

const UPCOMING_COUNT = 5;

type MonthGroup = {
  key: string;
  date: string;
  shares: number;
  value: number;
  grants: { name: string; shares: number }[];
};

const grantBreakdown = (group: MonthGroup) =>
  group.grants.map((g) => `${g.name} ${g.shares.toLocaleString()}`).join(" · ");

type Unit = "shares" | "dollars";
type GroupMode = "stock" | "grant";

const shares = (n: number) => `${Math.round(n).toLocaleString()} ${Math.round(n) === 1 ? "share" : "shares"}`;
const signedMoney = (n: number) => `${n >= 0 ? "+" : "−"}${formatRsuMoney(Math.abs(n))}`;
const signedPct = (n: number) => `${Math.abs(n).toFixed(0)}%`;

const changeText = (delta: number, pct: number, against: string) =>
  `${delta >= 0 ? "Up" : "Down"} ${signedPct(pct)} ${against} (${signedMoney(delta)})`;

export function RsuOverview({
  settlements,
  grants,
  stockMap,
  totalRsuValue,
  timeline,
  unvested,
  pendingSettlement,
  totalValueRows,
  groupMode,
  setGroupMode,
  appreciation,
  forecast,
  unit,
  setUnit,
  prices,
  setPrices,
  selectedGrantId,
  setSelectedGrantId,
}: {
  settlements: RsuSettlement[];
  grants: Grant[];
  stockMap: Map<string, Stock>;
  totalRsuValue: number;
  timeline: ValueTimeline;
  unvested: ShareValueSummary;
  pendingSettlement: ShareValueSummary;
  totalValueRows: TotalValueRow[];
  groupMode: GroupMode;
  setGroupMode: (mode: GroupMode) => void;
  appreciation: StockAppreciationRow[];
  forecast: ForecastChartData;
  unit: Unit;
  setUnit: (unit: Unit) => void;
  prices: Map<string, number>;
  setPrices: (prices: Map<string, number>) => void;
  selectedGrantId: string | null;
  setSelectedGrantId: (id: string) => void;
}) {
  const heldShares = useMemo(() => settlements.reduce((s, st) => s + settlementNetShares(st), 0), [settlements]);

  const upcomingMonths = useMemo(() => {
    const byMonth = new Map<string, MonthGroup>();
    for (const gf of forecast.grantForecasts) {
      for (const f of gf.futureVests) {
        const key = f.date.slice(0, 7);
        const group = byMonth.get(key) ?? { key, date: f.date, shares: 0, value: 0, grants: [] };
        group.shares += f.shares;
        group.value += f.projectedValue;
        const existing = group.grants.find((g) => g.name === gf.grant.name);
        if (existing) existing.shares += f.shares;
        else group.grants.push({ name: gf.grant.name, shares: f.shares });
        byMonth.set(key, group);
      }
    }
    return [...byMonth.values()]
      .map((g) => ({ ...g, grants: g.grants.sort((a, b) => b.shares - a.shares) }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [forecast.grantForecasts]);
  const next = upcomingMonths[0] ?? null;

  const hasSchedule = grants.some((g) => g.vestingSchedule);
  const activeId = selectedGrantId ?? forecast.grantForecasts[0]?.grant.id;
  const activeForecast = forecast.grantForecasts.find((g) => g.grant.id === activeId);

  const valueFormat = (value: number) => (unit === "dollars" ? formatRsuMoney(value) : shares(value));
  const axisFormat = unit === "dollars" ? formatRsuAxisValue : undefined;

  const totals = totalValueRows.reduce(
    (acc, r) => ({
      settledShares: acc.settledShares + r.settledShares,
      toVestShares: acc.toVestShares + r.toVestShares,
      value: acc.value + r.settledValue + r.toVestValue,
    }),
    { settledShares: 0, toVestShares: 0, value: 0 },
  );

  return (
    <div className={styles.page}>
      <SummaryPanel
        metrics={[
          {
            key: "yours",
            label: "Yours now",
            value: <AnimatedNumber value={totalRsuValue} format={formatRsuMoney} />,
            sub: `${shares(heldShares)} delivered to you`,
          },
          ...(pendingSettlement.shares > 0
            ? [
                {
                  key: "waiting",
                  label: "Waiting to settle",
                  value: <AnimatedNumber value={pendingSettlement.currentValue} format={formatRsuMoney} />,
                  sub: `${shares(pendingSettlement.shares)} vested, not yet delivered`,
                },
              ]
            : []),
          ...(unvested.shares > 0
            ? [
                {
                  key: "vesting",
                  label: "Still vesting",
                  value: <AnimatedNumber value={unvested.currentValue} format={formatRsuMoney} />,
                  sub: (
                    <>
                      <span>{shares(unvested.shares)}</span>
                      <Chip tone={unvested.delta >= 0 ? "up" : "down"}>
                        {signedPct(unvested.pct)} {unvested.delta >= 0 ? "above" : "below"} grant price
                      </Chip>
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />

      {next && (
        <RecordSection title="Coming up" description="Upcoming vests by month across all grants, valued at today's price.">
          <div className={styles.nextVest}>
            <span className={styles.nextVestLabel}>Next vest</span>
            <div className={styles.nextVestBody}>
              <span className={styles.nextVestText}>
                {formatShortDate(next.date)} — <strong>{shares(next.shares)}</strong>
                {next.grants.length > 1 ? ` across ${next.grants.length} grants` : ` of ${next.grants[0].name}`}, about{" "}
                <strong>{formatRsuMoney(next.value)}</strong>
              </span>
              {next.grants.length > 1 && <span className={styles.nextVestBreakdown}>{grantBreakdown(next)}</span>}
            </div>
          </div>
          {upcomingMonths.length > 1 && (
            <RecordList>
              {upcomingMonths.slice(1, UPCOMING_COUNT + 1).map((m) => (
                <RecordRow
                  key={m.key}
                  title={formatShortDate(m.date)}
                  summary={m.grants.length > 1 ? `${grantBreakdown(m)} · ${shares(m.shares)}` : `${m.grants[0].name} · ${shares(m.shares)}`}
                  trailing={formatRsuMoney(m.value)}
                  expanded={false}
                />
              ))}
            </RecordList>
          )}
        </RecordSection>
      )}

      {totalValueRows.length > 0 && (
        <RecordSection
          title="Holdings"
          description="What you hold and what's still to vest, valued at today's price."
          actions={
            <SegmentGroup.Root value={groupMode} onValueChange={(e) => setGroupMode(e.value as GroupMode)} size="sm">
              <SegmentGroup.Indicator />
              <SegmentGroup.Items
                items={[
                  { value: "grant", label: "By grant" },
                  { value: "stock", label: "By stock" },
                ]}
              />
            </SegmentGroup.Root>
          }
        >
          <RecordList>
            {totalValueRows.map((r) => (
              <RecordRow
                key={r.id}
                title={r.label}
                summary={`${r.settledShares.toLocaleString()} held (${formatRsuMoney(r.settledValue)}) · ${r.toVestShares.toLocaleString()} still to vest (${formatRsuMoney(r.toVestValue)})`}
                trailing={formatRsuMoney(r.settledValue + r.toVestValue)}
                expanded={false}
              />
            ))}
            {totalValueRows.length > 1 && (
              <RecordRow
                title={<strong>Total</strong>}
                summary={`${totals.settledShares.toLocaleString()} held · ${totals.toVestShares.toLocaleString()} still to vest`}
                trailing={formatRsuMoney(totals.value)}
                expanded={false}
              />
            )}
          </RecordList>
        </RecordSection>
      )}

      {appreciation.length > 0 && (
        <RecordSection title="Gains" description="How your delivered shares have done against the grant price and your cost basis.">
          <RecordList>
            {appreciation.map((row) => (
              <RecordRow
                key={row.stock.id}
                title={row.stock.ticker}
                summary={
                  <>
                    <span className={row.grantDelta >= 0 ? styles.money : styles.debtColor}>
                      {changeText(row.grantDelta, row.grantPct, "since grant")}
                    </span>
                    {" · "}
                    <span className={row.basisDelta >= 0 ? styles.money : styles.debtColor}>
                      {changeText(row.basisDelta, row.basisPct, "vs. cost basis")}
                    </span>
                  </>
                }
                trailing={formatRsuMoney(row.currentTotal)}
                expanded={false}
              />
            ))}
          </RecordList>
        </RecordSection>
      )}

      {hasSchedule && forecast.allPoints.length >= 2 && (
        <RecordSection
          title="Vesting forecast"
          description={
            unit === "dollars"
              ? "Projected value at the prices below — try a different price to see what your grants could be worth."
              : "Shares vested so far and what's scheduled to come."
          }
          actions={
            <SegmentGroup.Root value={unit} onValueChange={(e) => setUnit(e.value as Unit)} size="sm">
              <SegmentGroup.Indicator />
              <SegmentGroup.Items
                items={[
                  { value: "shares", label: "Shares" },
                  { value: "dollars", label: "Dollars" },
                ]}
              />
            </SegmentGroup.Root>
          }
        >
          {unit === "dollars" && (
            <div className={styles.whatIf}>
              {[...prices.entries()].map(([stockId, price]) => {
                const stock = stockMap.get(stockId);
                const max = Math.max((stock?.currentPrice ?? price) * 10, 1000);
                const update = (value: number) => {
                  if (!Number.isFinite(value) || value <= 0) return;
                  const nextPrices = new Map(prices);
                  nextPrices.set(stockId, value);
                  setPrices(nextPrices);
                };
                return (
                  <label key={stockId} className={styles.whatIfRow}>
                    <span className={styles.whatIfTicker}>{stock?.ticker ?? stockId} at</span>
                    <input
                      type="range"
                      min={1}
                      max={max}
                      step={1}
                      value={price}
                      onChange={(e) => update(Number(e.target.value))}
                    />
                    <input
                      className={styles.priceInput}
                      type="number"
                      min={1}
                      step="any"
                      value={price}
                      onChange={(e) => update(Number(e.target.value))}
                    />
                    {stock && price !== stock.currentPrice && (
                      <button className={styles.resetPrice} onClick={() => update(stock.currentPrice)}>
                        Reset to {formatRsuMoney(stock.currentPrice)}
                      </button>
                    )}
                  </label>
                );
              })}
            </div>
          )}
          <div className={styles.chartGrid}>
            <div className={styles.chartCard}>
              <span className={styles.chartTitle}>Over time</span>
              <div className={styles.chartBody}>
                <LineChart
                  x={forecast.allPoints.map((p) => p.date)}
                  barCharts={[
                    { name: "Scheduled", y: forecast.allPoints.map((p) => p.forecast), color: "var(--info)" },
                    { name: "Vested", y: forecast.allPoints.map((p) => p.actual), color: "var(--fg-success)" },
                  ]}
                  legend
                  legendDirection="h"
                  legendAlign="start"
                  lineShape="hv"
                  tooltipValueFormat={valueFormat}
                  axisValueFormat={axisFormat}
                />
              </div>
            </div>
            {forecast.sortedYears.length > 0 && (
              <div className={styles.chartCard}>
                <span className={styles.chartTitle}>Per year</span>
                <div className={styles.chartBody}>
                  <StackedBarChart
                    data={[
                      {
                        x: forecast.sortedYears,
                        y: forecast.sortedYears.map((y) => forecast.yearlyActual.get(y) ?? 0),
                        name: "Vested",
                        type: "bar",
                      },
                      {
                        x: forecast.sortedYears,
                        y: forecast.sortedYears.map((y) => forecast.yearlyForecast.get(y) ?? 0),
                        name: "Scheduled",
                        type: "bar",
                      },
                    ]}
                    legend
                    legendDirection="h"
                    legendAlign="start"
                    tooltipValueFormat={valueFormat}
                    axisValueFormat={axisFormat}
                  />
                </div>
              </div>
            )}
          </div>
        </RecordSection>
      )}

      {timeline.dates.length >= 2 && (
        <RecordSection
          title="Value over time"
          description="How your shares moved from unvested to delivered, all at today's price. Ends at your latest vest or settlement."
        >
          <div className={styles.chartCard}>
            <div className={styles.chartBody}>
              <LineChart
                x={timeline.dates}
                barCharts={[
                  { name: "Delivered", y: timeline.settled, color: "var(--fg-success)" },
                  { name: "Waiting to settle", y: timeline.pending, color: "var(--fg-warning)" },
                  { name: "Unvested", y: timeline.unvested, color: "var(--info)" },
                ]}
                legend
                legendDirection="h"
                legendAlign="start"
                lineShape="hv"
                tooltipValueFormat={formatRsuMoney}
                axisValueFormat={formatRsuAxisValue}
              />
            </div>
          </div>
        </RecordSection>
      )}

      {activeForecast && (
        <details className={styles.details}>
          <summary className={styles.detailsSummary}>Full vesting schedule</summary>
          <div className={styles.detailsBody}>
            {forecast.grantForecasts.length > 1 && (
              <select
                className={styles.fieldInput}
                value={activeId}
                onChange={(e) => setSelectedGrantId(e.target.value)}
              >
                {forecast.grantForecasts.map((gf) => (
                  <option key={gf.grant.id} value={gf.grant.id}>
                    {gf.grant.name}
                    {gf.ticker ? ` (${gf.ticker})` : ""}
                  </option>
                ))}
              </select>
            )}
            <EntityTable
              columns={[
                { header: "Date", render: (f) => formatShortDate(f.date) },
                { header: "Shares", align: "right", render: (f) => f.shares.toLocaleString() },
                { header: "Value today", align: "right", render: (f) => formatRsuMoney(f.projectedValue) },
                {
                  header: "Status",
                  render: (f) => (
                    <span className={f.isPast ? styles.forecastStatusPast : styles.forecastStatusFuture}>
                      {f.isPast ? "Vested" : "Upcoming"}
                    </span>
                  ),
                },
              ]}
              rows={activeForecast.forecast.map((f, idx) => ({ ...f, id: String(idx) }))}
              rowClassName={(f) => (f.isPast ? styles.forecastPastRow : undefined)}
            />
          </div>
        </details>
      )}
    </div>
  );
}
