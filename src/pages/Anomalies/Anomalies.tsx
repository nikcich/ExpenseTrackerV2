import { useMemo, useState } from "react";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { Button, SegmentGroup } from "@chakra-ui/react";
import { FiCheckCircle, FiSliders } from "react-icons/fi";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { SummaryPanel } from "@/components/SummaryPanel/SummaryPanel";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordList, RecordRow } from "@/components/RecordList/RecordList";
import { useExpenses } from "@/hooks/expenses";
import { detectAnomalies, Anomaly } from "@/utils/anomalies";
import { formatCurrency } from "@/utils/utils";
import { pad2 } from "@/utils/periods";
import { useSettingsStore } from "@/store/SettingsStore";
import { setNavFilter } from "@/store/NavFilterStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { Pages } from "@/types/routes";
import { dateRangeRules, categoryRule, FilterRule } from "@/utils/custom-filter";
import styles from "./Anomalies.module.scss";
import { plural } from "@/utils/text";
import { AnimatedNumber } from "@/components/AnimatedNumber/AnimatedNumber";

type Order = "NEWEST" | "BIGGEST";

const monthDate = (month: string) => new Date(`${month}-01T00:00:00`);
const monthLabel = (month: string): string => format(monthDate(month), "MMMM yyyy");
const shortMonth = (month: string): string => format(monthDate(month), "MMM yyyy");


const monthRange = (month: string): { start: string; end: string } => {
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${pad2(lastDay)}` };
};

const describe = (a: Anomaly) =>
  `${a.multiplier.toFixed(1)}× your usual ${formatCurrency(a.typical)} · ${formatCurrency(a.excess)} more`;

export function Anomalies() {
  const navigate = useNavigate();
  const expenses = useExpenses();
  const anomalyMultiplier = useSettingsStore("anomalyMultiplier");
  const anomalyMinOver = useSettingsStore("anomalyMinOver");
  const anomalyWindow = useSettingsStore("anomalyWindow");
  const [order, setOrder] = useState<Order>("NEWEST");

  const anomalies = useMemo(
    () =>
      detectAnomalies(expenses, {
        multiplier: anomalyMultiplier,
        minOver: anomalyMinOver,
        windowMonths: anomalyWindow,
      }),
    [expenses, anomalyMultiplier, anomalyMinOver, anomalyWindow],
  );

  const stats = useMemo(() => {
    const extra = anomalies.reduce((sum, a) => sum + a.excess, 0);
    const counts = new Map<string, number>();
    for (const a of anomalies) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
    return { extra, top };
  }, [anomalies]);

  const byMonth = useMemo(() => {
    const groups = new Map<string, Anomaly[]>();
    for (const a of anomalies) groups.set(a.month, [...(groups.get(a.month) ?? []), a]);
    return [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, items]) => ({ month, items: items.sort((x, y) => y.excess - x.excess) }));
  }, [anomalies]);

  const biggest = useMemo(() => [...anomalies].sort((a, b) => b.excess - a.excess), [anomalies]);

  const open = (a: Anomaly) => {
    const { start, end } = monthRange(a.month);
    const rules: FilterRule[] = [...dateRangeRules(start, end), categoryRule("tags", a.category)];
    setNavFilter(rules, `${a.category} · ${shortMonth(a.month)}`);
    navigate(Pages.TableView);
  };

  const row = (a: Anomaly, withMonth: boolean) => (
    <RecordRow
      key={`${a.category}-${a.month}`}
      title={a.category}
      summary={withMonth ? `${shortMonth(a.month)} · ${describe(a)}` : describe(a)}
      trailing={formatCurrency(a.amount)}
      expanded={false}
      onToggle={() => open(a)}
    />
  );

  return (
    <GenericPage
      title="Anomalies"
      hasRange={false}
      actions={
        anomalies.length > 0 ? (
          <SegmentGroup.Root value={order} onValueChange={(e) => setOrder(e.value as Order)}>
            <SegmentGroup.Indicator />
            <SegmentGroup.Items
              items={[
                { value: "NEWEST", label: "Newest" },
                { value: "BIGGEST", label: "Biggest" },
              ]}
            />
          </SegmentGroup.Root>
        ) : undefined
      }
    >
      <div className={styles.page}>
        {anomalies.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={<FiCheckCircle />}
              title="Nothing unusual"
              description="No category spent far more than usual in any month. Spikes will show up here."
            />
          </div>
        ) : (
          <>
            <SummaryPanel
              metrics={[
                {
                  key: "extra",
                  label: "Extra spending",
                  value: <AnimatedNumber value={stats.extra} format={formatCurrency} />,
                  tone: "warn",
                  sub: "above what's usual for those categories",
                },
                {
                  key: "found",
                  label: "Spikes found",
                  value: <AnimatedNumber value={anomalies.length} format={(n) => String(Math.round(n))} />,
                  sub: `across ${plural(byMonth.length, "month", "months")}`,
                },
                ...(stats.top
                  ? [
                      {
                        key: "often",
                        label: "Spikes most often",
                        value: stats.top[0],
                        sub: plural(stats.top[1], "time", "times"),
                      },
                    ]
                  : []),
              ]}
            />

            <div className={styles.results}>
              {order === "NEWEST" ? (
                byMonth.map(({ month, items }) => (
                  <section key={month} className={styles.monthGroup}>
                    <span className={styles.monthTitle}>{monthLabel(month)}</span>
                    <RecordList>{items.map((a) => row(a, false))}</RecordList>
                  </section>
                ))
              ) : (
                <RecordList>{biggest.map((a) => row(a, true))}</RecordList>
              )}
            </div>
          </>
        )}

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>How this works</summary>
          <div className={styles.detailsBody}>
            <p>
              Each month, every category is compared with its typical month — the median of the previous{" "}
              {anomalyWindow} months. It counts as a spike when it's more than {anomalyMultiplier}× typical or{" "}
              {formatCurrency(anomalyMinOver)} over it. Categories need at least 3 earlier months to compare against.
              Click a spike to see its transactions.
            </p>
            <Button size="sm" variant="outline" onClick={() => enableOverlay(Overlay.SettingsModal)}>
              <FiSliders /> Adjust sensitivity in Settings
            </Button>
          </div>
        </details>
      </div>
    </GenericPage>
  );
}
