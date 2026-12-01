import { useCallback, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@chakra-ui/react";
import { FiChevronLeft, FiEdit3, FiFolder, FiList, FiTrash2 } from "react-icons/fi";
import { differenceInCalendarDays, format } from "date-fns";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import { InsightsView } from "@/components/InsightsView/InsightsView";
import { EmptyState } from "@/components/ui/empty-state";
import { toaster } from "@/components/ui/toaster";
import { useExpensesStore } from "@/store/store";
import { setNavFilter } from "@/store/NavFilterStore";
import { Expense } from "@/types/types";
import { Pages } from "@/types/routes";
import { categoryRule } from "@/utils/custom-filter";
import { getExpenseKind, INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { formatCurrency, parseLocalDate } from "@/utils/utils";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import styles from "./Groups.module.scss";

const RESERVED: string[] = [INCOME_GROUP, SAVINGS_GROUP];
const TOP_TAGS = 3;

type TagShare = { name: string; pct: number };

type GroupSummary = {
  name: string;
  items: Expense[];
  total: number;
  start: Date;
  end: Date;
  topTags: TagShare[];
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const topTagShares = (items: Expense[]): TagShare[] => {
  const byTag = new Map<string, number>();
  let total = 0;
  for (const e of items) {
    if (getExpenseKind(e) !== "expense" || e.amount <= 0) continue;
    const tag = e.tags[0] || "Untagged";
    byTag.set(tag, (byTag.get(tag) ?? 0) + e.amount);
    total += e.amount;
  }
  if (total === 0) return [];
  return [...byTag.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_TAGS)
    .map(([name, amount]) => ({ name, pct: Math.round((amount / total) * 100) }));
};

function summarizeGroups(allExpenses: Expense[]): GroupSummary[] {
  const byGroup = new Map<string, Expense[]>();
  for (const e of allExpenses) {
    if (!e.group) continue;
    const list = byGroup.get(e.group);
    if (list) list.push(e);
    else byGroup.set(e.group, [e]);
  }

  return [...byGroup.entries()].map(([name, items]) => {
    const dates = items.map((e) => parseLocalDate(e.date).getTime());
    return {
      name,
      items,
      total: items.reduce((sum, e) => sum + e.amount, 0),
      start: new Date(Math.min(...dates)),
      end: new Date(Math.max(...dates)),
      topTags: topTagShares(items),
    };
  });
}

const formatDates = (start: Date, end: Date): string => {
  const sameYear = start.getFullYear() === end.getFullYear();
  if (differenceInCalendarDays(end, start) === 0) return format(start, "MMM d, yyyy");
  if (sameYear && start.getMonth() === end.getMonth()) {
    return `${format(start, "MMM d")} – ${format(end, "d, yyyy")}`;
  }
  if (sameYear) return `${format(start, "MMM d")} – ${format(end, "MMM d, yyyy")}`;
  return `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`;
};

const describeSpan = (g: GroupSummary): string => {
  const days = differenceInCalendarDays(g.end, g.start) + 1;
  return [formatDates(g.start, g.end), days > 1 ? plural(days, "day", "days") : null, plural(g.items.length, "item", "items")]
    .filter(Boolean)
    .join(" · ");
};

const GroupCard = ({ group }: { group: GroupSummary }) => {
  const navigate = useNavigate();
  const reserved = group.name === INCOME_GROUP || group.name === SAVINGS_GROUP;
  const reimbursed = group.total < 0 && !reserved;
  const valueClass =
    group.name === INCOME_GROUP
      ? styles.valuePos
      : group.name === SAVINGS_GROUP
        ? styles.valueNeutral
        : reimbursed
          ? styles.valuePos
          : "";

  return (
    <button
      className={styles.groupCard}
      onClick={() => navigate(`${Pages.Groups}/${encodeURIComponent(group.name)}`)}
    >
      <div className={styles.cardTop}>
        <span className={styles.groupName}>{group.name}</span>
        <span className={`${styles.groupTotal} ${valueClass}`}>{formatCurrency(Math.abs(group.total))}</span>
      </div>
      <span className={styles.groupMeta}>
        {describeSpan(group)}
        {reimbursed && " · net reimbursement"}
      </span>
      {group.topTags.length > 0 && (
        <div className={styles.tagShares}>
          {group.topTags.map((t) => (
            <span key={t.name} className={styles.tagShare}>
              {t.name} <span className={styles.tagPct}>{t.pct}%</span>
            </span>
          ))}
        </div>
      )}
    </button>
  );
};

function GroupsList() {
  const navigate = useNavigate();
  const { value: allExpenses } = useExpensesStore();
  const groups = useMemo(() => summarizeGroups(allExpenses ?? []), [allExpenses]);

  const userGroups = useMemo(
    () => groups.filter((g) => !RESERVED.includes(g.name)).sort((a, b) => b.end.getTime() - a.end.getTime()),
    [groups],
  );
  const reservedGroups = useMemo(
    () =>
      groups
        .filter((g) => RESERVED.includes(g.name))
        .sort((a, b) => RESERVED.indexOf(a.name) - RESERVED.indexOf(b.name)),
    [groups],
  );

  return (
    <GenericPage
      title="Groups"
      hasRange={false}
      needsData={false}
      actions={
        <Button size="sm" variant="ghost" onClick={() => navigate(Pages.TableView)}>
          <FiList /> Assign in Transactions
        </Button>
      }
    >
      <div className={styles.page}>
        {userGroups.length === 0 ? (
          <div className={styles.emptyState}>
            <EmptyState
              icon={<FiFolder />}
              title="No groups yet"
              description="Groups collect everything that belonged to one thing — a trip, a move, a renovation. Select transactions and choose Group to make one."
              action={
                <Button size="sm" variant="outline" onClick={() => navigate(Pages.TableView)}>
                  Go to Transactions
                </Button>
              }
            />
          </div>
        ) : (
          <section className={styles.section}>
            <div className={styles.groupGrid}>
              {userGroups.map((g) => (
                <GroupCard key={g.name} group={g} />
              ))}
            </div>
          </section>
        )}

        {reservedGroups.length > 0 && (
          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTitle}>Income & savings</span>
              <span className={styles.sectionHint}>
                Entries in these groups count as income or savings instead of spending.
              </span>
            </div>
            <div className={styles.groupGrid}>
              {reservedGroups.map((g) => (
                <GroupCard key={g.name} group={g} />
              ))}
            </div>
          </section>
        )}
      </div>
    </GenericPage>
  );
}

function GroupDetail({ groupName }: { groupName: string }) {
  const navigate = useNavigate();
  const service = useExpenseTrackerService();
  const { value: allExpenses } = useExpensesStore();
  const isReserved = RESERVED.includes(groupName);

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(groupName);
  const [working, setWorking] = useState(false);

  const items = useMemo(() => (allExpenses ?? []).filter((e) => e.group === groupName), [allExpenses, groupName]);

  const otherGroups = useMemo(
    () => [...new Set((allExpenses ?? []).map((e) => e.group).filter((g): g is string => !!g && g !== groupName))],
    [allExpenses, groupName],
  );

  const setGroupOn = useCallback(
    async (expenses: Expense[], group: string | undefined) => {
      setWorking(true);
      const res = await service.updateBulkExpenses(
        expenses.map((e) => e.id),
        expenses.map((e) => ({ ...e, group })),
      );
      setWorking(false);
      return res.status < 400;
    },
    [service],
  );

  const handleRename = useCallback(async () => {
    const next = renameValue.trim();
    setRenaming(false);
    if (!next || next === groupName || items.length === 0) return;
    if (await setGroupOn(items, next)) {
      navigate(`${Pages.Groups}/${encodeURIComponent(next)}`, { replace: true });
    }
  }, [renameValue, groupName, items, setGroupOn, navigate]);

  const handleRemove = useCallback(async () => {
    const removed = [...items];
    if (removed.length === 0) return;
    if (!(await setGroupOn(removed, undefined))) {
      toaster.create({ title: "Couldn't remove the group", type: "error" });
      return;
    }
    navigate(Pages.Groups, { replace: true });
    toaster.create({
      title: `Removed “${groupName}”`,
      description: `${plural(removed.length, "transaction is", "transactions are")} no longer in a group.`,
      type: "success",
      duration: 10000,
      action: {
        label: "Undo",
        onClick: async () => {
          await service.updateBulkExpenses(
            removed.map((e) => e.id),
            removed,
          );
        },
      },
    });
  }, [items, groupName, setGroupOn, navigate, service]);

  const showInTransactions = useCallback(() => {
    setNavFilter([categoryRule("group", groupName)], groupName);
    navigate(Pages.TableView);
  }, [groupName, navigate]);

  const trimmed = renameValue.trim();

  return (
    <GenericPage
      title={groupName}
      hasRange={false}
      needsData={false}
      leading={
        <button className={styles.back} onClick={() => navigate(Pages.Groups)} aria-label="All groups">
          <FiChevronLeft /> Groups
        </button>
      }
      actions={
        <div className={styles.actions}>
          {items.length > 0 && (
            <Button size="sm" variant="ghost" onClick={showInTransactions}>
              <FiList /> Show in Transactions
            </Button>
          )}
          {!isReserved && items.length > 0 && (
            <>
              <Button
                size="sm"
                variant="ghost"
                disabled={working}
                onClick={() => {
                  setRenameValue(groupName);
                  setRenaming(true);
                }}
              >
                <FiEdit3 /> Rename
              </Button>
              <Button size="sm" variant="ghost" colorPalette="red" disabled={working} onClick={handleRemove}>
                <FiTrash2 /> Remove group
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className={styles.page}>
        {renaming && (
          <div className={styles.renameCard}>
            <label className={styles.renameLabel} htmlFor="rename-group-input">
              Rename “{groupName}”
            </label>
            <span className={styles.sectionHint}>
              Renames the group on all {plural(items.length, "transaction", "transactions")}. Picking an existing
              name merges the two groups.
            </span>
            <input
              id="rename-group-input"
              className={styles.fieldInput}
              value={renameValue}
              autoFocus
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleRename();
                if (e.key === "Escape") setRenaming(false);
              }}
              list="rename-group-options"
            />
            <datalist id="rename-group-options">
              {otherGroups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <div className={styles.renameActions}>
              {trimmed === INCOME_GROUP && (
                <span className={styles.valuePos}>These will be counted as income, not spending.</span>
              )}
              {trimmed === SAVINGS_GROUP && (
                <span className={styles.valueNeutral}>These will be counted as savings, not spending.</span>
              )}
              <Button size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                colorPalette="blue"
                disabled={working || trimmed === "" || trimmed === groupName}
                onClick={handleRename}
              >
                {otherGroups.includes(trimmed) ? "Merge" : "Rename"}
              </Button>
            </div>
          </div>
        )}
        <InsightsView
          items={items}
          variant="group"
          emptyTitle="Nothing in this group"
          emptyDescription="The group may have been removed or renamed."
        />
      </div>
    </GenericPage>
  );
}

export function Groups() {
  const { groupName } = useParams();

  if (!groupName) return <GroupsList />;
  return <GroupDetail groupName={decodeURIComponent(groupName)} />;
}
