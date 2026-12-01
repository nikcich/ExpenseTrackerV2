import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Menu } from "@chakra-ui/react";
import { BsThreeDotsVertical } from "react-icons/bs";
import { FiChevronLeft, FiChevronRight, FiEdit3, FiFolder, FiList, FiTrash2 } from "react-icons/fi";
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
import { colorForName } from "@/utils/colors";
import { RecordList, RecordRow, RecordSection } from "@/components/RecordList/RecordList";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import styles from "./Groups.module.scss";
import { plural } from "@/utils/text";

const RESERVED: string[] = [INCOME_GROUP, SAVINGS_GROUP];
const TOP_TAGS = 3;

type TagShare = { name: string; share: number };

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
    .map(([name, amount]) => ({ name, share: amount / total }));
};

type GroupSummary = {
  name: string;
  items: Expense[];
  total: number;
  start: Date;
  end: Date;
  topTags: TagShare[];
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

const SHORT_SPAN_DAYS = 31;

const describeSpan = (g: GroupSummary): string => {
  const days = differenceInCalendarDays(g.end, g.start) + 1;
  return [
    formatDates(g.start, g.end),
    days > 1 && days <= SHORT_SPAN_DAYS ? plural(days, "day", "days") : null,
    plural(g.items.length, "transaction", "transactions"),
  ]
    .filter(Boolean)
    .join(" · ");
};

const openGroupPath = (name: string) => `${Pages.Groups}/${encodeURIComponent(name)}`;

const ShareBar = ({ tags }: { tags: TagShare[] }) => {
  const rest = Math.max(0, 1 - tags.reduce((s, t) => s + t.share, 0));
  return (
    <div className={styles.shares}>
      <div className={styles.shareBar} aria-hidden>
        {tags.map((t) => (
          <span key={t.name} style={{ flexGrow: t.share, background: colorForName(t.name) }} />
        ))}
        {rest > 0.005 && <span className={styles.shareRest} style={{ flexGrow: rest }} />}
      </div>
      <div className={styles.shareLegend}>
        {tags.map((t) => (
          <span key={t.name} className={styles.shareItem}>
            <span className={styles.shareDot} style={{ background: colorForName(t.name) }} />
            {t.name}
            <span className={styles.sharePct}>{Math.round(t.share * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
};

const GroupCard = ({ group }: { group: GroupSummary }) => {
  const navigate = useNavigate();
  const reimbursed = group.total < 0;

  return (
    <button className={styles.groupCard} onClick={() => navigate(openGroupPath(group.name))}>
      <span className={styles.cardTop}>
        <span className={styles.groupName}>{group.name}</span>
        <FiChevronRight className={styles.cardChevron} aria-hidden />
      </span>
      <span className={`${styles.groupTotal} ${reimbursed ? styles.valuePos : ""}`}>
        {formatCurrency(Math.abs(group.total))}
        {reimbursed && <span className={styles.totalNote}>net reimbursed</span>}
      </span>
      <span className={styles.groupMeta}>{describeSpan(group)}</span>
      {group.topTags.length > 0 && <ShareBar tags={group.topTags} />}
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
      actionsInline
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
          <div className={styles.groupGrid}>
            {userGroups.map((g) => (
              <GroupCard key={g.name} group={g} />
            ))}
          </div>
        )}

        {reservedGroups.length > 0 && (
          <RecordSection
            title="Income & savings"
            description="Entries in these groups count as income or savings instead of spending."
          >
            <RecordList>
              {reservedGroups.map((g) => (
                <RecordRow
                  key={g.name}
                  title={g.name}
                  summary={describeSpan(g)}
                  trailing={
                    <span className={g.name === INCOME_GROUP ? styles.valuePos : styles.valueNeutral}>
                      {formatCurrency(Math.abs(g.total))}
                    </span>
                  }
                  expanded={false}
                  onToggle={() => navigate(openGroupPath(g.name))}
                />
              ))}
            </RecordList>
          </RecordSection>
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
  const renameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renaming) return;
    const id = window.setTimeout(() => renameInput.current?.select(), 60);
    return () => window.clearTimeout(id);
  }, [renaming]);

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
        items.length > 0 ? (
          <div className={styles.actions}>
            <Button size="sm" variant="ghost" onClick={showInTransactions}>
              <FiList /> Show in Transactions
            </Button>
            {!isReserved && (
              <Menu.Root>
                <Menu.Trigger asChild>
                  <Button size="sm" variant="ghost" aria-label="More actions" disabled={working}>
                    <BsThreeDotsVertical />
                  </Button>
                </Menu.Trigger>
                <Menu.Positioner>
                  <Menu.Content minW="11rem">
                    <Menu.Item
                      value="rename"
                      onClick={() => {
                        setRenameValue(groupName);
                        setRenaming(true);
                      }}
                    >
                      <FiEdit3 /> Rename…
                    </Menu.Item>
                    <Menu.Separator />
                    <Menu.Item value="remove" color="fg.error" onClick={handleRemove}>
                      <FiTrash2 /> Remove group
                    </Menu.Item>
                  </Menu.Content>
                </Menu.Positioner>
              </Menu.Root>
            )}
          </div>
        ) : undefined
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
              ref={renameInput}
              value={renameValue}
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
