import { Flex, Text } from "@chakra-ui/react";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Expense, Tag } from "@/types/types";
import { getExpenseKind, ExpenseKind } from "@/utils/expense-utils";
import { Tag as TagComp } from "@chakra-ui/react";
import { FaChevronDown } from "react-icons/fa";
import { FaChevronUp } from "react-icons/fa";
import styles from "./DataTable.module.scss";
import { setSelection, useSelection } from "@/store/SelectionStore";
import { enableOverlay, Overlay } from "@/store/OverlayStore";
import { useSettingsStore } from "@/store/SettingsStore";
import { format } from "date-fns";
import { formatCompactCurrency } from "@/utils/utils";
import { useQuickWheel } from "@/hooks/useQuickWheel";
import { useIsMobile } from "@/hooks/useIsMobile";
import { RadialActions } from "../RadialActions/RadialActions";

const kindPalette = (kind: ExpenseKind) =>
  kind === "income" ? "green" : kind === "savings" ? "yellow" : "purple";

const GroupCell = ({
  group,
  kind,
}: {
  group?: string;
  kind: ExpenseKind;
}) => {
  return (
    <div className={styles.tagCell}>
      {group && (
        <TagComp.Root colorPalette={kindPalette(kind)}>
          <TagComp.Label>{group}</TagComp.Label>
        </TagComp.Root>
      )}
    </div>
  );
};

const TagsCell = ({ tags }: { tags: Tag[] }) => {
  return (
    <div className={styles.tagCell}>
      {tags.map((tag) => (
        <TagComp.Root key={tag} colorPalette="orange">
          <TagComp.Label>{tag}</TagComp.Label>
        </TagComp.Root>
      ))}
    </div>
  );
};

type SortKey = keyof Expense;
type SortDirection = "asc" | "desc";

const compareDates = (
  date1: string,
  date2: string,
  order: SortDirection
): number => {
  const date1Obj = new Date(date1);
  const date2Obj = new Date(date2);

  if (order === "asc") {
    return date1Obj < date2Obj ? -1 : 1;
  } else {
    return date1Obj > date2Obj ? -1 : 1;
  }
};

const ROW_HEIGHT = 70;
const MOBILE_ROW_HEIGHT = 68;
const OVERSCAN = 5;

const MOBILE_SORTS: { key: SortKey; label: string }[] = [
  { key: "date", label: "Date" },
  { key: "amount", label: "Amount" },
  { key: "description", label: "Description" },
  { key: "group", label: "Group" },
  { key: "tags", label: "Tags" },
];

const PaginationIndicator = ({
  endIndex,
  total,
  scrollTop,
  rowHeight,
}: {
  endIndex: number;
  total: number;
  scrollTop: number;
  rowHeight: number;
}) => {
  if (total === 0) return null;

  const firstVisible = Math.max(1, Math.floor(scrollTop / rowHeight) + 1);
  const lastVisible = Math.min(total, endIndex);

  return (
    <Flex
      justify="flex-end"
      px={4}
      py={1.5}
      borderTop="1px solid"
      borderColor="var(--chakra-colors-border-muted)"
      fontSize="xs"
      color="fg.subtle"
      flexShrink={0}
    >
      <Text>
        {firstVisible}–{lastVisible} of {total}
      </Text>
    </Flex>
  );
};

type RowProps = {
  item: Expense;
  selected: boolean;
  onToggle: (id: string, index: number, shift: boolean) => void;
  onEdit: (id: string) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onCellHover: (col: "groups" | "tags" | null) => void;
  index: number;
  selectable: boolean;
  compactAmounts: boolean;
};

const GRID_WITH_CHECK = "50px 130px 150px 150px 1fr 100px";
const GRID_NO_CHECK = "130px 150px 150px 1fr 100px";

const TableRow = memo<RowProps>(
  ({ item, index, selected, onToggle, onEdit, onMouseEnter, onMouseLeave, onCellHover, selectable, compactAmounts }) => {
    return (
      <tr
        data-selected={selected ? "" : undefined}
        onClick={
          selectable
            ? (e) => onToggle(item.id, index, e.shiftKey)
            : undefined
        }
        onDoubleClick={() => onEdit(item.id)}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        style={{ gridTemplateColumns: selectable ? GRID_WITH_CHECK : GRID_NO_CHECK }}
      >
        {selectable && (
          <td
            className={styles.leftCenterContent}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(item.id, index, e.shiftKey);
            }}
          >
            <input
              type="checkbox"
              checked={selected}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(item.id, index, e.shiftKey);
              }}
            />
          </td>
        )}

        <td
          className={styles.leftCenterContent}
          data-col="group"
          onMouseEnter={() => onCellHover("groups")}
          onMouseLeave={() => onCellHover(null)}
        >
          <GroupCell group={item.group} kind={getExpenseKind(item)} />
        </td>

        <td
          className={styles.leftCenterContent}
          data-col="tags"
          onMouseEnter={() => onCellHover("tags")}
          onMouseLeave={() => onCellHover(null)}
        >
          <TagsCell tags={item.tags} />
        </td>

        <td className={styles.leftCenterContent}>
          {format(new Date(item.date), "MM-dd-yyyy")}
        </td>

        <td className={styles.leftCenterContent}>{item.description}</td>

        <td className={styles.leftCenterContent}>
          <span className={item.amount < 0 ? styles.income : styles.expense}>
            {compactAmounts
              ? formatCompactCurrency(item.amount)
              : `$${item.amount.toFixed(2)}`}
          </span>
        </td>
      </tr>
    );
  }
);

const MobileRow = memo<{
  item: Expense;
  index: number;
  selected: boolean;
  onToggle: (id: string, index: number, shift: boolean) => void;
  onEdit: (id: string) => void;
  selectable: boolean;
  compactAmounts: boolean;
}>(({ item, index, selected, onToggle, onEdit, selectable, compactAmounts }) => {
  const kind = getExpenseKind(item);
  return (
    <tr
      data-selected={selected ? "" : undefined}
      onClick={() => onEdit(item.id)}
      style={{
        gridTemplateColumns: selectable ? "2.4rem minmax(0, 1fr) auto" : "minmax(0, 1fr) auto",
        height: MOBILE_ROW_HEIGHT,
      }}
    >
      {selectable && (
        <td
          className={styles.mobileCheck}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(item.id, index, false);
          }}
        >
          <input type="checkbox" checked={selected} readOnly aria-label="Select transaction" />
        </td>
      )}
      <td className={styles.mobileMain}>
        <span className={styles.mobileDesc}>{item.description}</span>
        <span className={styles.mobileMeta}>
          <span className={styles.mobileDate}>
            {format(new Date(item.date), new Date(item.date).getFullYear() === new Date().getFullYear() ? "MMM d" : "MMM d, yyyy")}
          </span>
          {item.group && (
            <TagComp.Root size="sm" colorPalette={kindPalette(kind)} className={styles.mobileChip}>
              <TagComp.Label>{item.group}</TagComp.Label>
            </TagComp.Root>
          )}
          {item.tags.slice(0, 1).map((tag) => (
            <TagComp.Root key={tag} size="sm" colorPalette="orange" className={styles.mobileChip}>
              <TagComp.Label>{tag}</TagComp.Label>
            </TagComp.Root>
          ))}
          {item.tags.length > 1 && <span className={styles.mobileDate}>+{item.tags.length - 1}</span>}
        </span>
      </td>
      <td className={styles.mobileAmount}>
        <span className={item.amount < 0 ? styles.income : styles.expense}>
          {compactAmounts ? formatCompactCurrency(item.amount) : `$${item.amount.toFixed(2)}`}
        </span>
      </td>
    </tr>
  );
});

export const CoreTable = memo(({ items, selectable = true }: { items: Expense[]; selectable?: boolean }) => {
  const selection = useSelection();
  const isMobile = useIsMobile();
  const rowHeight = isMobile ? MOBILE_ROW_HEIGHT : ROW_HEIGHT;
  const compactAmounts = useSettingsStore("compactAmounts");
  const [sortColumn, setSortColumn] = useState<SortKey>("date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [scrollTop, setScrollTop] = useState(0);
  const lastSelectedIndexRef = useRef<number | null>(null);
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  const quickWheel = useQuickWheel();

  const handleCellHover = useCallback(
    (col: "groups" | "tags" | null) => quickWheel.setHoveredColumn(col),
    [quickWheel.setHoveredColumn]
  );

  const handleSort = useCallback(
    (column: SortKey) => {
      if (column === sortColumn) {
        setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortDirection("asc");
      }

      setSortColumn(column);
    },
    [sortColumn]
  );

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const aVal = a[sortColumn];
      const bVal = b[sortColumn];

      if (sortColumn === "tags") {
        return sortDirection === "asc"
          ? a.tags.length - b.tags.length
          : b.tags.length - a.tags.length;
      }

      if (sortColumn === "group") {
        return sortDirection === "asc"
          ? (a.group ?? "").localeCompare(b.group ?? "")
          : (b.group ?? "").localeCompare(a.group ?? "");
      }

      if (sortColumn === "date") {
        return compareDates(aVal as string, bVal as string, sortDirection);
      }

      if (typeof aVal === "number") {
        return sortDirection === "asc"
          ? aVal - (bVal as number)
          : (bVal as number) - aVal;
      }

      return sortDirection === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }, [items, sortColumn, sortDirection]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(600);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setViewportHeight(entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scrollFrame = useRef<number | null>(null);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      setScrollTop(el.scrollTop);
    });
  }, []);

  useEffect(
    () => () => {
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    },
    [],
  );

  const visibleCount = Math.ceil(viewportHeight / rowHeight);

  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);

  const endIndex = Math.min(
    sortedItems.length,
    startIndex + visibleCount + OVERSCAN * 2
  );

  const visibleItems = sortedItems.slice(startIndex, endIndex);

  const toggleSelection = useCallback(
    (id: string, index: number, shift: boolean) => {
      setSelection((prev) => {
        if (!shift) {
          lastSelectedIndexRef.current = index;
          return prev.includes(id)
            ? prev.filter((x) => x !== id)
            : [...prev, id];
        }

        const start = lastSelectedIndexRef.current ?? 0;

        const [from, to] = start < index ? [start, index] : [index, start];

        const rangeIds = sortedItems.slice(from, to + 1).map((i) => i.id);

        lastSelectedIndexRef.current = index;

        const merged = new Set(prev);
        rangeIds.forEach((id) => merged.add(id));

        return Array.from(merged);
      });
    },
    [setSelection, sortedItems]
  );

  const editRow = useCallback((id: string) => {
    setSelection([id]);
    enableOverlay(Overlay.EditModal);
  }, []);

  useEffect(() => {
    if (!headerCheckboxRef.current) return;

    headerCheckboxRef.current.indeterminate =
      selection.length > 0 && selection.length < items.length;
  }, [selection.length, items.length]);

  return (
    <div className={styles.virtualizedTable}>
      {isMobile ? (
        <div className={styles.mobileHeader}>
          {selectable ? (
            <label className={styles.mobileSelectAll}>
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                checked={items.length > 0 && selection.length === items.length}
                onChange={(e) => setSelection(e.target.checked ? items.map((i) => i.id) : [])}
              />
              <span>{selection.length > 0 ? `${selection.length} selected` : "Select all"}</span>
            </label>
          ) : (
            <span className={styles.mobileCount}>{items.length.toLocaleString()} transactions</span>
          )}
          <span className={styles.mobileSort}>
            <select
              value={sortColumn}
              onChange={(e) => {
                const key = e.target.value as SortKey;
                setSortColumn(key);
                setSortDirection(key === "date" || key === "amount" ? "desc" : "asc");
              }}
              aria-label="Sort by"
            >
              {MOBILE_SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortDirection((d) => (d === "asc" ? "desc" : "asc"))}
              aria-label={sortDirection === "asc" ? "Ascending" : "Descending"}
            >
              {sortDirection === "asc" ? <FaChevronUp size={12} /> : <FaChevronDown size={12} />}
            </button>
          </span>
        </div>
      ) : (
      <table className={styles.headerTable}>
        <thead>
          <tr style={{ gridTemplateColumns: selectable ? GRID_WITH_CHECK : GRID_NO_CHECK }}>
            {selectable && (
              <th
                onClick={(e) => {
                  e.stopPropagation();
                  setSelection(
                    selection.length === 0 ? items.map((i) => i.id) : []
                  );
                }}
                className={styles.leftCenterContent}
              >
                <input
                  ref={headerCheckboxRef}
                  className={styles.headerCheckbox}
                  type="checkbox"
                  checked={selection.length === items.length}
                  onChange={(e) =>
                    setSelection(e.target.checked ? items.map((i) => i.id) : [])
                  }
                />
              </th>
            )}

            <th
              onClick={() => handleSort("group")}
              className={styles.leftCenterContent}
            >
              <span className={styles.header}>
                Group
                {sortColumn === "group" &&
                  (sortDirection === "asc" ? (
                    <FaChevronUp size={14} />
                  ) : (
                    <FaChevronDown size={14} />
                  ))}
              </span>
            </th>

            <th
              onClick={() => handleSort("tags")}
              className={styles.leftCenterContent}
            >
              <span className={styles.header}>
                Tags
                {sortColumn === "tags" &&
                  (sortDirection === "asc" ? (
                    <FaChevronUp size={14} />
                  ) : (
                    <FaChevronDown size={14} />
                  ))}
              </span>
            </th>

            <th
              onClick={() => handleSort("date")}
              className={styles.leftCenterContent}
            >
              <span className={styles.header}>
                Date
                {sortColumn === "date" &&
                  (sortDirection === "asc" ? (
                    <FaChevronUp size={14} />
                  ) : (
                    <FaChevronDown size={14} />
                  ))}
              </span>
            </th>

            <th
              onClick={() => handleSort("description")}
              className={styles.leftCenterContent}
            >
              <span className={styles.header}>
                Description
                {sortColumn === "description" &&
                  (sortDirection === "asc" ? (
                    <FaChevronUp size={14} />
                  ) : (
                    <FaChevronDown size={14} />
                  ))}
              </span>
            </th>

            <th
              onClick={() => handleSort("amount")}
              className={styles.leftCenterContent}
            >
              <span className={styles.header}>
                Amount
                {sortColumn === "amount" &&
                  (sortDirection === "asc" ? (
                    <FaChevronUp size={14} />
                  ) : (
                    <FaChevronDown size={14} />
                  ))}
              </span>
            </th>
          </tr>
        </thead>
      </table>
      )}

      {/* ===== Scrollable Virtualized Body ===== */}
      <div className={styles.bodyScroll} ref={bodyRef} onScroll={onScroll}>
        <div
          className={styles.spacer}
          style={{ height: sortedItems.length * rowHeight }}
        >
          <table
            className={styles.bodyTable}
            style={{ top: startIndex * rowHeight }}
          >
            <tbody>
              {visibleItems.map((item, i) => {
                const index = startIndex + i;

                if (isMobile) {
                  return (
                    <MobileRow
                      key={item.id}
                      item={item}
                      index={index}
                      selected={selection.includes(item.id)}
                      onToggle={toggleSelection}
                      onEdit={editRow}
                      selectable={selectable}
                      compactAmounts={compactAmounts}
                    />
                  );
                }

                return (
                  <TableRow
                    key={item.id}
                    item={item}
                    index={index}
                    selected={selection.includes(item.id)}
                    onToggle={toggleSelection}
                    onEdit={editRow}
                    onMouseEnter={() => quickWheel.setHoveredRowId(item.id)}
                    onMouseLeave={() => quickWheel.setHoveredRowId(null)}
                    onCellHover={handleCellHover}
                    selectable={selectable}
                    compactAmounts={compactAmounts}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <PaginationIndicator
        endIndex={endIndex}
        total={sortedItems.length}
        scrollTop={scrollTop}
        rowHeight={rowHeight}
      />

      {quickWheel.isActive && (
        <RadialActions
          actions={quickWheel.actions}
          position={quickWheel.position}
          hoveredAction={quickWheel.hoveredAction}
          onActionEnter={quickWheel.onActionEnter}
          onActionLeave={quickWheel.onActionLeave}
        />
      )}
    </div>
  );
});
