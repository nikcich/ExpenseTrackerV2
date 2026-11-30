import { Heading, Flex, Spinner } from "@chakra-ui/react";
import styles from "./GenericPage.module.scss";
import { JSX, useEffect, useMemo, useState } from "react";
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
import { FaXmark } from "react-icons/fa6";
import { useLocation } from "react-router-dom";
import { FiInbox } from "react-icons/fi";

const LOADING_DURATION_MS = 100;

const useHasDisplayData = (withinRange: boolean): boolean => {
  const filteredExpenses = useFilteredExpenses();
  const filteredIncome = useFilteredIncome();
  const filteredSavings = useFilteredSavings();
  const expenses = useExpenses();
  const income = useIncome();
  const savings = useSavings();

  if (withinRange) {
    return filteredExpenses.length > 0 || filteredIncome.length > 0 || filteredSavings.length > 0;
  }
  return expenses.length > 0 || income.length > 0 || savings.length > 0;
};

const useInitialLoading = () => {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  return loading;
};

const emptyStateConfig: Record<string, { title: string; description: string }> =
  {
    "/": {
      title: "No data yet",
      description:
        "Import a CSV file or create an expense manually to populate your overview.",
    },
    "/table-view": {
      title: "No transactions yet",
      description:
        "Import a CSV file or create an expense manually to populate the table.",
    },
    "/accounts": {
      title: "No account snapshots yet",
      description:
        "Add an assets/debts snapshot to start tracking your net worth here.",
    },
    "/anomalies": {
      title: "No expenses yet",
      description:
        "Import a CSV file or create an expense manually so unusual spending can be detected.",
    },
    "/rsu": {
      title: "No RSU vests yet",
      description: "Add a vest event to start tracking your RSU holdings here.",
    },
  };

export const GenericPage = ({
  actions,
  leading,
  title,
  children,
  footer,
  hasRange = true,
  needsData = true,
}: {
  actions?: JSX.Element;
  leading?: JSX.Element;
  title: string;
  children: React.ReactNode;
  footer?: JSX.Element;
  hasRange?: boolean;
  needsData?: boolean;
}) => {
  const [range] = useDebouncedBrushRange();
  const hasDisplayData = useHasDisplayData(hasRange);
  const initialLoading = useInitialLoading();
  const location = useLocation();

  const dateRangeText = useMemo(() => {
    if (range) {
      const start = new Date(range[0]);
      const end = new Date(range[1]);

      const formattedStart = format(start, "EEE MMM d yyyy");
      const formattedEnd = format(end, "EEE MMM d yyyy");

      return `${formattedStart} - ${formattedEnd}`;
    }

    return "";
  }, [range]);

  const displayContent = hasDisplayData || !needsData;
  const config = emptyStateConfig[location.pathname];

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleWrap}>
          {leading}
          <Heading size="xl">
            {title}
            {hasRange ? (dateRangeText !== "" ? `: ${dateRangeText}` : "") : ""}
          </Heading>
          {hasRange && range && (
            <button
              className={styles.clearRange}
              onClick={() => setInstantBrushRange(undefined)}
              aria-label="Clear date range"
            >
              <FaXmark /> Clear
            </button>
          )}
        </div>

        <div className={styles.actions}>{actions}</div>
      </div>
      <div className={styles.children}>
        {initialLoading && needsData && (
          <Flex direction="column" gap={4} p={6} height="100%" align={"center"} justify={"center"}>
            <Spinner scale={5}/>
          </Flex>
        )}
        {!initialLoading && displayContent && <>{children}</>}
        {!initialLoading && !displayContent && (
          <div className={styles.noData}>
            <EmptyState
              icon={<FiInbox />}
              title={config?.title ?? "No data to display"}
              description={
                config?.description ??
                "Import a CSV file or adjust the date range to see data here."
              }
            />
          </div>
        )}
      </div>

      <div className={styles.footer}>{footer}</div>
    </div>
  );
};
