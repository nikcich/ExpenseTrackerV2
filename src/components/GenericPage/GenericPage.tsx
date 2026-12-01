import { Button, Heading } from "@chakra-ui/react";
import styles from "./GenericPage.module.scss";
import { JSX, useEffect, useState } from "react";
import { useDebouncedBrushRange, setInstantBrushRange } from "@/store/store";
import { format } from "date-fns";
import {
  useExpenses,
  useFilteredExpenses,
  useFilteredIncome,
  useFilteredSavings,
  useIncome,
  useSavings,
} from "@/hooks/expenses";
import { EmptyState } from "@/components/ui/empty-state";
import { FiCalendar, FiInbox, FiX } from "react-icons/fi";
import { useLocation } from "react-router-dom";
import { enableOverlay, Overlay } from "@/store/OverlayStore";

const LOADING_DURATION_MS = 100;

const useDataPresence = (): { inRange: boolean; any: boolean } => {
  const filteredExpenses = useFilteredExpenses();
  const filteredIncome = useFilteredIncome();
  const filteredSavings = useFilteredSavings();
  const expenses = useExpenses();
  const income = useIncome();
  const savings = useSavings();

  return {
    inRange: filteredExpenses.length > 0 || filteredIncome.length > 0 || filteredSavings.length > 0,
    any: expenses.length > 0 || income.length > 0 || savings.length > 0,
  };
};

const useInitialLoading = () => {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  return loading;
};

const emptyStateConfig: Record<string, { title: string; description: string }> = {
  "/table-view": {
    title: "No transactions yet",
    description: "Import a CSV file or add an expense by hand to see your transactions here.",
  },
  "/anomalies": {
    title: "No expenses yet",
    description: "Import a CSV file or add an expense by hand so unusual spending can be spotted.",
  },
  "/recurring": {
    title: "No expenses yet",
    description: "Import a few months of transactions and subscriptions and bills that repeat will show up here.",
  },
  "/review": {
    title: "Nothing to review yet",
    description: "Import a CSV file or add transactions by hand to get a monthly review.",
  },
};

const formatRange = ([start, end]: [number, number]): string => {
  const s = new Date(start);
  const e = new Date(end);
  if (s.getFullYear() === e.getFullYear()) {
    return `${format(s, "MMM d")} – ${format(e, "MMM d, yyyy")}`;
  }
  return `${format(s, "MMM d, yyyy")} – ${format(e, "MMM d, yyyy")}`;
};

export const GenericPage = ({
  actions,
  leading,
  title,
  children,
  footer,
  hasRange = true,
  needsData = true,
  actionsInline = false,
}: {
  actions?: JSX.Element;
  leading?: JSX.Element;
  title: string;
  children: React.ReactNode;
  footer?: JSX.Element;
  hasRange?: boolean;
  needsData?: boolean;
  actionsInline?: boolean;
}) => {
  const [range] = useDebouncedBrushRange();
  const presence = useDataPresence();
  const initialLoading = useInitialLoading();
  const location = useLocation();

  const hasDisplayData = hasRange ? presence.inRange : presence.any;
  const displayContent = hasDisplayData || !needsData;
  const outOfRange = hasRange && presence.any && !presence.inRange;
  const config = emptyStateConfig[location.pathname];

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleWrap}>
          {leading}
          <Heading size="xl" className={styles.title}>
            {title}
          </Heading>
          {hasRange && range && (
            <div className={styles.rangePill}>
              <button
                className={styles.rangeLabel}
                onClick={() => enableOverlay(Overlay.DateRangeModal)}
                title="Change date range"
              >
                <FiCalendar />
                {formatRange(range)}
              </button>
              <button
                className={styles.rangeClear}
                onClick={() => setInstantBrushRange(undefined)}
                aria-label="Show all dates"
                title="Show all dates"
              >
                <FiX />
              </button>
            </div>
          )}
        </div>

        <div className={`${styles.actions} ${actionsInline ? styles.actionsInline : ""}`}>{actions}</div>
      </div>
      <div className={styles.children}>
        {!(initialLoading && needsData) && displayContent && <>{children}</>}
        {!initialLoading && !displayContent && (
          <div className={styles.noData}>
            {outOfRange ? (
              <EmptyState
                icon={<FiCalendar />}
                title="Nothing in this date range"
                description="You have data, just not between these dates."
                action={
                  <Button size="sm" variant="outline" onClick={() => setInstantBrushRange(undefined)}>
                    Show all dates
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<FiInbox />}
                title={config?.title ?? "No data yet"}
                description={config?.description ?? "Import a CSV file from the Data page to get started."}
              />
            )}
          </div>
        )}
      </div>

      <div className={styles.footer}>{footer}</div>
    </div>
  );
};
