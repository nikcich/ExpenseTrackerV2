import { useMemo, useState } from "react";
import { format } from "date-fns";
import { useNavigate } from "react-router-dom";
import { Button } from "@chakra-ui/react";
import { FiCheck, FiPlus, FiRepeat } from "react-icons/fi";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { Chip, PanelNote, SummaryPanel, type PanelMetric } from "@/components/SummaryPanel/SummaryPanel";
import { AnimatedNumber } from "@/components/AnimatedNumber/AnimatedNumber";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { useExpenses } from "@/hooks/expenses";
import { useForecastConfig } from "@/store/store";
import { setNavFilter } from "@/store/NavFilterStore";
import { Pages } from "@/types/routes";
import type { ForecastConfigData } from "@/types/types";
import { textRule } from "@/utils/custom-filter";
import { CADENCE_LABEL, detectRecurring, forecastPeriodFor, recurringTotal, type RecurringCharge } from "@/utils/recurring";
import { formatCurrency, formatPrice, parseLocalDate } from "@/utils/utils";
import { plural } from "@/utils/text";
import { toaster } from "@/components/ui/toaster";
import styles from "./Recurring.module.scss";

const HISTORY_ROWS = 6;

const priceDelta = (c: RecurringCharge) => (c.priceChange ? c.priceChange.to - c.priceChange.from : 0);

const changeChip = (c: RecurringCharge) => {
  const delta = priceDelta(c);
  if (!delta) return null;
  return (
    <Chip tone={delta > 0 ? "down" : "up"}>
      {delta > 0 ? "↑" : "↓"} {formatPrice(Math.abs(delta))}
    </Chip>
  );
};

const inForecast = (config: ForecastConfigData | null, c: RecurringCharge) =>
  (config?.expenses ?? []).some((e) => (e.name ?? "").trim().toLowerCase() === c.name.trim().toLowerCase());

export function Recurring() {
  const navigate = useNavigate();
  const expenses = useExpenses();
  const { config, saveConfig } = useForecastConfig();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showStopped, setShowStopped] = useState(false);

  const charges = useMemo(() => detectRecurring(expenses), [expenses]);
  const active = useMemo(() => charges.filter((c) => c.active), [charges]);
  const stopped = useMemo(
    () => charges.filter((c) => !c.active).sort((a, b) => b.lastDate.getTime() - a.lastDate.getTime()),
    [charges],
  );
  const changed = useMemo(
    () => active.filter((c) => c.priceChange).sort((a, b) => Math.abs(priceDelta(b)) - Math.abs(priceDelta(a))),
    [active],
  );
  const nextUp = useMemo(
    () => [...active].sort((a, b) => a.nextDate.getTime() - b.nextDate.getTime())[0] ?? null,
    [active],
  );
  const monthly = recurringTotal(charges);

  const openTransactions = (c: RecurringCharge) => {
    setNavFilter([textRule(c.searchTerm)], `Recurring · ${c.name}`);
    navigate(Pages.TableView);
  };

  const addToForecast = (c: RecurringCharge) => {
    const base: ForecastConfigData = config ?? {
      startBalance: 0,
      reserve: 0,
      startDate: "",
      endDate: "",
      incomeStreams: [],
      expenses: [],
    };
    saveConfig({
      ...base,
      expenses: [
        ...(base.expenses ?? []),
        {
          name: c.name,
          day: c.nextDate.getDate(),
          amount: Math.round(c.amount * 100) / 100,
          period: forecastPeriodFor(c.cadence),
          firstDate: format(c.nextDate, "yyyy-MM-dd"),
        },
      ],
    });
    toaster.create({
      title: `Added ${c.name} to your forecast`,
      description: "If a broader rule already covers it, lower that rule so it isn't counted twice.",
      type: "success",
    });
  };

  const metrics: PanelMetric[] = [
    {
      key: "monthly",
      label: "Per month",
      value: <AnimatedNumber value={monthly} format={formatCurrency} />,
      sub: `${formatCurrency(monthly * 12)} a year`,
      hint: "Active recurring charges, converted to a monthly amount",
    },
    {
      key: "active",
      label: "Active",
      value: (
        <>
          {active.length} <PanelNote>{active.length === 1 ? "charge" : "charges"}</PanelNote>
        </>
      ),
      sub: stopped.length > 0 ? `${stopped.length} stopped` : undefined,
    },
    {
      key: "changes",
      label: "Price changes",
      value: changed.length,
      tone: changed.some((c) => priceDelta(c) > 0) ? "warn" : undefined,
      sub: changed[0] ? (
        <>
          {changed[0].name} {changeChip(changed[0])}
        </>
      ) : (
        "none in the last 4 months"
      ),
    },
    ...(nextUp
      ? [
          {
            key: "next",
            label: "Next up",
            value: format(nextUp.nextDate, "MMM d"),
            sub: `${nextUp.name} · ${formatPrice(nextUp.amount)}`,
          },
        ]
      : []),
  ];

  const row = (c: RecurringCharge) => {
    const open = openKey === c.key;
    const forecasted = inForecast(config, c);
    const history = [...c.items].reverse().slice(0, HISTORY_ROWS);
    return (
      <RecordRow
        key={c.key}
        title={
          <span className={styles.title}>
            {c.name} {c.active && changeChip(c)}
          </span>
        }
        summary={
          c.active
            ? [`${formatPrice(c.amount)} ${CADENCE_LABEL[c.cadence]}`, `next ${format(c.nextDate, "MMM d")}`, c.tag]
                .filter(Boolean)
                .join(" · ")
            : `Last charged ${format(c.lastDate, "MMM d, yyyy")} · was ${formatPrice(c.amount)} ${CADENCE_LABEL[c.cadence]}`
        }
        trailing={c.active ? `${formatCurrency(c.monthly)}/mo` : undefined}
        expanded={open}
        onToggle={() => setOpenKey(open ? null : c.key)}
      >
        <div className={styles.detail}>
          {c.priceChange && (
            <span className={priceDelta(c) > 0 ? styles.changeUp : styles.changeDown}>
              {priceDelta(c) > 0 ? "Went up" : "Went down"} from {formatPrice(c.priceChange.from)} to{" "}
              {formatPrice(c.priceChange.to)} on {format(c.priceChange.date, "MMM d")}
              {priceDelta(c) > 0 ? ` · ${formatCurrency(priceDelta(c) * (c.monthly / c.amount) * 12)} more a year` : ""}
            </span>
          )}
          <div className={styles.history}>
            {history.map((e, i) => {
              const before = history[i + 1];
              const bumped = before && Math.abs(e.amount - before.amount) >= 0.5;
              return (
                <div key={e.id} className={styles.historyRow}>
                  <span className={styles.historyDate}>{format(parseLocalDate(e.date), "MMM d, yyyy")}</span>
                  <span className={styles.historyDesc}>{e.description}</span>
                  <span className={`${styles.historyAmount} ${bumped ? styles.historyBumped : ""}`}>{formatPrice(e.amount)}</span>
                </div>
              );
            })}
          </div>
          <div className={styles.actions}>
            <span className={styles.meta}>
              {plural(c.items.length, "charge", "charges")} since {format(c.firstDate, "MMM yyyy")}
              {c.group ? ` · ${c.group}` : ""}
            </span>
            <div className={styles.buttons}>
              <Button size="sm" variant="ghost" onClick={() => openTransactions(c)}>
                See transactions
              </Button>
              {c.active &&
                (forecasted ? (
                  <Button size="sm" variant="outline" disabled>
                    <FiCheck /> In forecast
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => addToForecast(c)}>
                    <FiPlus /> Add to forecast
                  </Button>
                ))}
            </div>
          </div>
        </div>
      </RecordRow>
    );
  };

  return (
    <GenericPage title="Recurring" hasRange={false}>
      <div className={styles.page}>
        {charges.length === 0 ? (
          <div className={styles.empty}>
            <EmptyState
              icon={<FiRepeat />}
              title="No recurring charges yet"
              description="Charges that repeat on a schedule, like subscriptions and bills, show up here once they've appeared a few times."
            />
          </div>
        ) : (
          <>
            <SummaryPanel metrics={metrics} />
            <RecordSection
              title="Active"
              description="Subscriptions and bills that repeat on a schedule, found in your transactions."
            >
              <RecordList empty="Nothing is charging you on a schedule right now.">{active.map(row)}</RecordList>
            </RecordSection>
            {stopped.length > 0 && (
              <RecordSection
                title="Stopped"
                description="These used to repeat but haven't been charged when expected."
                actions={
                  <button className={styles.linkBtn} onClick={() => setShowStopped((v) => !v)}>
                    {showStopped ? "Hide" : `Show ${stopped.length}`}
                  </button>
                }
              >
                {showStopped && <RecordList>{stopped.map(row)}</RecordList>}
              </RecordSection>
            )}
          </>
        )}

        <details className={styles.details}>
          <summary className={styles.detailsSummary}>How this works</summary>
          <div className={styles.detailsBody}>
            <p>
              Transactions are grouped by merchant (the description without numbers like store IDs). A group counts as
              recurring when most of its charges arrive on a steady schedule (weekly, every 2 weeks, monthly, quarterly
              or yearly) for a similar amount. It's marked stopped when the next charge is overdue. A price change is
              flagged when the latest amount differs from the one before it in the last 4 months.
            </p>
          </div>
        </details>
      </div>
    </GenericPage>
  );
}
