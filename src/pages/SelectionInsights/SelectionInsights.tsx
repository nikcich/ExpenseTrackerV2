import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { FiChevronLeft } from "react-icons/fi";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { InsightsView } from "@/components/InsightsView/InsightsView";
import { useSelection } from "@/store/SelectionStore";
import { useExpensesStore } from "@/store/store";
import { Pages } from "@/types/routes";
import styles from "@/components/InsightsView/InsightsView.module.scss";
import pageStyles from "./SelectionInsights.module.scss";

export function SelectionInsights() {
  const navigate = useNavigate();
  const selection = useSelection();
  const { value: allExpenses } = useExpensesStore();

  const selectedItems = useMemo(() => {
    if (!allExpenses || selection.length === 0) return [];
    const ids = new Set(selection);
    return allExpenses.filter((e) => ids.has(e.id));
  }, [allExpenses, selection]);

  return (
    <GenericPage
      title="Selection insights"
      hasRange={false}
      needsData={false}
      leading={
        <button className={pageStyles.back} onClick={() => navigate(Pages.TableView)}>
          <FiChevronLeft /> Transactions
        </button>
      }
    >
      <div className={styles.page}>
        <InsightsView
          items={selectedItems}
          emptyTitle={selection.length === 0 ? "Nothing selected" : "Selected items no longer exist"}
          emptyDescription={
            selection.length === 0
              ? "Select transactions, then choose Insights in the selection bar to see a summary of just those."
              : "The selected items may have been deleted. Go back and make a new selection."
          }
        />
      </div>
    </GenericPage>
  );
}
