import { CoreTable } from "@/components/DataTable/DataTable";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { BrushScrubber } from "@/components/Brush/BrushScrubber";
import styles from "./TableView.module.scss";
import {
  useFilteredExpenses,
  useFilteredIncome,
  useFilteredSavings,
  useGetExpenseById,
} from "@/hooks/expenses";
import { useExpensesStore } from "@/store/store";
import { getExpenseKind } from "@/utils/expense-utils";
import { expenseMatchesSearch } from "@/utils/search";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, CloseButton, Dialog, Input, Menu, Portal, Text } from "@chakra-ui/react";
import { LuFilter } from "react-icons/lu";
import { BsThreeDotsVertical } from "react-icons/bs";
import { FiBarChart2, FiChevronLeft, FiEdit2, FiFolder, FiPlus, FiTag, FiTrash2, FiX, FiZap } from "react-icons/fi";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { useSelection, setSelection } from "@/store/SelectionStore";
import { useFilterRules } from "@/store/FilterStore";
import { useNavFilter, clearNavFilter, takeNavReturn } from "@/store/NavFilterStore";
import { ALL_NAV_ITEMS } from "@/types/nav";
import { getChartWidgetDef } from "@/pages/Charts/widgets";
import type { ChartWidgetType } from "@/store/ChartsStore";
import { matchesRules } from "@/utils/custom-filter";
import { debounce } from "lodash";
import { Pages } from "@/types/routes";
import type { Expense } from "@/types/types";
import { toaster } from "@/components/ui/toaster";
import { useIsMobile } from "@/hooks/useIsMobile";

const pageLabel = (path: string): string => {
  if (path.startsWith(`${Pages.Groups}/`)) return decodeURIComponent(path.slice(Pages.Groups.length + 1));
  if (path.startsWith(`${Pages.Charts}/`)) {
    return getChartWidgetDef(path.slice(Pages.Charts.length + 1) as ChartWidgetType)?.label ?? "Charts";
  }
  if (path === Pages.SelectionInsights) return "Insights";
  return ALL_NAV_ITEMS.find((i) => i.page === path)?.label ?? "Back";
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const useUndoableDelete = () => {
  const service = useExpenseTrackerService();

  return useCallback(
    (deleted: Expense[], title: string) => {
      toaster.create({
        title,
        type: "success",
        duration: 10000,
        action: {
          label: "Undo",
          onClick: async () => {
            const res = await service.restoreExpenses(deleted);
            toaster.create(
              res.status >= 400
                ? { title: "Couldn't undo", description: res.header, type: "error" }
                : { title: `Restored ${plural(deleted.length, "transaction", "transactions")}`, type: "success" },
            );
          },
        },
      });
    },
    [service],
  );
};

const DeleteAllDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { value: allExpenses, setValue: setExpenses } = useExpensesStore();
  const offerUndo = useUndoableDelete();
  const count = allExpenses?.length ?? 0;

  const deleteAll = async () => {
    const deleted = [...(allExpenses ?? [])];
    onOpenChange(false);
    await setExpenses({});
    offerUndo(deleted, `Deleted ${plural(deleted.length, "transaction", "transactions")}`);
  };

  return (
    <Dialog.Root role="alertdialog" open={open} onOpenChange={(e) => onOpenChange(e.open)}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>Delete all {plural(count, "transaction", "transactions")}?</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Text color="fg.muted">
                This removes every transaction, including income and savings. You can undo it right afterwards.
                Accounts, RSU, budgets and settings aren't affected.
              </Text>
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
              </Dialog.ActionTrigger>
              <Button colorPalette="red" onClick={deleteAll}>
                Delete all
              </Button>
            </Dialog.Footer>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" onClick={() => onOpenChange(false)} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

const SelectionBar = ({ count, onDelete }: { count: number; onDelete: () => void }) => {
  const navigate = useNavigate();
  return (
    <div className={styles.selectionBar} role="toolbar" aria-label="Selected transactions">
      <span className={styles.selectionCount}>{plural(count, "selected", "selected")}</span>
      <div className={styles.selectionActions}>
        <button className={styles.selectionBtn} aria-label="Tag" onClick={() => enableOverlay(Overlay.TagModal)}>
          <FiTag />
          <span className={styles.selectionText}>Tag</span>
        </button>
        <button className={styles.selectionBtn} aria-label="Group" onClick={() => enableOverlay(Overlay.GroupModal)}>
          <FiFolder />
          <span className={styles.selectionText}>Group</span>
        </button>
        <button className={styles.selectionBtn} aria-label="Edit" onClick={() => enableOverlay(Overlay.EditModal)}>
          <FiEdit2 />
          <span className={styles.selectionText}>Edit</span>
        </button>
        <button className={styles.selectionBtn} aria-label="Insights" onClick={() => navigate(Pages.SelectionInsights)}>
          <FiBarChart2 />
          <span className={styles.selectionText}>Insights</span>
        </button>
        <button className={`${styles.selectionBtn} ${styles.selectionDelete}`} aria-label="Delete" onClick={onDelete}>
          <FiTrash2 />
          <span className={styles.selectionText}>Delete</span>
        </button>
      </div>
      <button className={styles.selectionClear} onClick={() => setSelection([])} aria-label="Clear selection">
        <FiX />
      </button>
    </div>
  );
};

export function TableView() {
  const service = useExpenseTrackerService();
  const expenses = useFilteredExpenses();
  const income = useFilteredIncome();
  const savings = useFilteredSavings();
  const getExpenseById = useGetExpenseById();
  const offerUndo = useUndoableDelete();

  const [includeIncome, setIncludeIncome] = useState(true);
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const [includeSavings, setIncludeSavings] = useState(true);
  const [includeUntagged, setIncludeUntagged] = useState(true);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [searchString, setSearchString] = useState("");
  const selection = useSelection();
  const customRules = useFilterRules();
  const navFilter = useNavFilter();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [returnTo, setReturnTo] = useState<string | null>(null);

  useEffect(() => {
    const path = takeNavReturn();
    if (path && path !== Pages.TableView) setReturnTo(path);
  }, []);

  const goBack = useCallback(() => {
    if (!returnTo) return;
    clearNavFilter();
    navigate(returnTo);
  }, [returnTo, navigate]);

  const normalizedSearch = useMemo(() => searchString.trim().toLowerCase(), [searchString]);
  const deferredSearch = useDeferredValue(normalizedSearch);

  const debouncedSetSearch = useMemo(() => debounce((value: string) => setSearchString(value), 300), []);

  useEffect(() => () => debouncedSetSearch.cancel(), [debouncedSetSearch]);

  const allItems = useMemo(() => [...expenses, ...income, ...savings], [expenses, income, savings]);

  const typeFilteredItems = useMemo(() => {
    return allItems.filter((item) => {
      const kind = getExpenseKind(item);
      const isIncome = kind === "income";
      const isSavings = kind === "savings";
      const isUntagged = !isIncome && !isSavings && item.tags.length === 0;
      const isExpense = !isIncome && !isSavings && !isUntagged;

      if (!includeIncome && isIncome) return false;
      if (!includeSavings && isSavings) return false;
      if (!includeExpenses && isExpense) return false;
      if (!includeUntagged && isUntagged) return false;
      return true;
    });
  }, [allItems, includeIncome, includeExpenses, includeSavings, includeUntagged]);

  const customFilteredItems = useMemo(() => {
    if (customRules.length === 0) return typeFilteredItems;
    return typeFilteredItems.filter((item) => matchesRules(customRules, item));
  }, [typeFilteredItems, customRules]);

  const items = useMemo(() => {
    if (!navFilter || navFilter.rules.length === 0) return customFilteredItems;
    return customFilteredItems.filter((item) => matchesRules(navFilter.rules, item));
  }, [customFilteredItems, navFilter]);

  const displayedItems = useMemo(() => {
    if (!deferredSearch) return items;
    return items.filter((item) => expenseMatchesSearch(item, deferredSearch));
  }, [items, deferredSearch]);

  const activeFilterCount =
    [includeIncome, includeExpenses, includeSavings, includeUntagged].filter((v) => !v).length +
    (customRules.length > 0 ? 1 : 0);

  const deleteSelection = useCallback(async () => {
    const deleted = selection.map((id) => getExpenseById(id)).filter((e): e is Expense => e !== undefined);
    if (deleted.length === 0) return;
    const res = await service.removeBulkExpenses(deleted.map((e) => e.id));
    if (res.status >= 400) {
      toaster.create({ title: "Couldn't delete", description: res.header, type: "error" });
      return;
    }
    setSelection([]);
    offerUndo(deleted, `Deleted ${plural(deleted.length, "transaction", "transactions")}`);
  }, [selection, getExpenseById, service, offerUndo]);

  const filterMenu = (compact: boolean) => (
            <Menu.Root closeOnSelect={false}>
              <Menu.Trigger asChild>
                {compact ? (
                  <Button
                    size="md"
                    variant={activeFilterCount > 0 ? "subtle" : "outline"}
                    className={styles.iconToolbarBtn}
                    aria-label={activeFilterCount > 0 ? `Filter, ${activeFilterCount} active` : "Filter"}
                  >
                    <LuFilter size={16} />
                    {activeFilterCount > 0 && <span className={styles.filterBadge}>{activeFilterCount}</span>}
                  </Button>
                ) : (
                  <Button size="sm" variant={activeFilterCount > 0 ? "subtle" : "ghost"}>
                    <LuFilter size={14} />
                    {activeFilterCount > 0 ? `Filter · ${activeFilterCount}` : "Filter"}
                  </Button>
                )}
              </Menu.Trigger>
              <Menu.Positioner>
                <Menu.Content minW="13rem">
                  <Menu.ItemGroup>
                    <Menu.ItemGroupLabel>Show</Menu.ItemGroupLabel>
                    <Menu.CheckboxItem value="expenses" checked={includeExpenses} onCheckedChange={setIncludeExpenses}>
                      Expenses
                      <Menu.ItemIndicator />
                    </Menu.CheckboxItem>
                    <Menu.CheckboxItem value="income" checked={includeIncome} onCheckedChange={setIncludeIncome}>
                      Income
                      <Menu.ItemIndicator />
                    </Menu.CheckboxItem>
                    <Menu.CheckboxItem value="savings" checked={includeSavings} onCheckedChange={setIncludeSavings}>
                      Savings
                      <Menu.ItemIndicator />
                    </Menu.CheckboxItem>
                    <Menu.CheckboxItem value="untagged" checked={includeUntagged} onCheckedChange={setIncludeUntagged}>
                      Untagged
                      <Menu.ItemIndicator />
                    </Menu.CheckboxItem>
                  </Menu.ItemGroup>
                  <Menu.Separator />
                  <Menu.Item value="custom" closeOnSelect onClick={() => enableOverlay(Overlay.FilterModal)}>
                    {customRules.length > 0 ? `Custom filter (${customRules.length} rules)…` : "Custom filter…"}
                  </Menu.Item>
                </Menu.Content>
              </Menu.Positioner>
            </Menu.Root>
  );

  const moreMenu = (compact: boolean) => (
            <Menu.Root>
              <Menu.Trigger asChild>
                <Button
                  size={compact ? "md" : "sm"}
                  variant={compact ? "outline" : "ghost"}
                  className={compact ? styles.iconToolbarBtn : styles.kebabBtn}
                  aria-label="More actions"
                >
                  <BsThreeDotsVertical size={16} />
                </Button>
              </Menu.Trigger>
              <Menu.Positioner>
                <Menu.Content>
                  {compact && (
                    <>
                      <Menu.Item value="auto-categorize" onClick={() => enableOverlay(Overlay.AutoCategorizeModal)}>
                        Auto-categorize
                      </Menu.Item>
                      <Menu.Separator />
                    </>
                  )}
                  <Menu.Item value="delete-all" onClick={() => setDeleteAllOpen(true)} color="fg.error">
                    Delete all transactions…
                  </Menu.Item>
                </Menu.Content>
              </Menu.Positioner>
            </Menu.Root>
  );

  return (
    <>
      <GenericPage
        title="Transactions"
        leading={
          returnTo ? (
            <button className={styles.back} onClick={goBack}>
              <FiChevronLeft /> {pageLabel(returnTo)}
            </button>
          ) : undefined
        }
        actionsInline={isMobile}
        actions={
          isMobile ? (
            <Button size="sm" colorPalette="blue" onClick={() => enableOverlay(Overlay.ManualModal)}>
              <FiPlus /> New
            </Button>
          ) : (
          <div className={styles.actionRow}>
            <Button size="sm" variant="ghost" onClick={() => enableOverlay(Overlay.AutoCategorizeModal)}>
              <FiZap /> Auto-categorize
            </Button>
            {filterMenu(false)}
            <Button size="sm" colorPalette="blue" onClick={() => enableOverlay(Overlay.ManualModal)}>
              <FiPlus /> New expense
            </Button>
            {moreMenu(false)}
          </div>
          )
        }
        footer={<BrushScrubber />}
      >
        <div className={styles.content}>
          {navFilter && navFilter.rules.length > 0 && (
            <div className={styles.navFilterBanner}>
              <span className={styles.navFilterText}>
                Showing transactions from <strong>{navFilter.source}</strong>
              </span>
              <button className={styles.navFilterClear} onClick={clearNavFilter}>
                Show all
              </button>
            </div>
          )}
          <div className={styles.toolbarRow}>
            <Input
              type="search"
              placeholder="Search transactions"
              onChange={(e) => debouncedSetSearch(e.target.value)}
              className={styles.searchInput}
            />
            {isMobile && (
              <>
                {filterMenu(true)}
                {moreMenu(true)}
              </>
            )}
            <span className={styles.resultCount}>{plural(displayedItems.length, "transaction", "transactions")}</span>
          </div>
          {selection.length > 0 && <SelectionBar count={selection.length} onDelete={deleteSelection} />}
          <div className={styles.tableWrap}>
            <CoreTable items={displayedItems} />
          </div>
        </div>
      </GenericPage>

      <DeleteAllDialog open={deleteAllOpen} onOpenChange={setDeleteAllOpen} />
    </>
  );
}
