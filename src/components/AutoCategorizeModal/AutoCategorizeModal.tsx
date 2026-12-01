import { closeAllOverlays, Overlay, useActiveOverlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Button, SegmentGroup } from "@chakra-ui/react";
import { useCallback, useMemo, useState } from "react";
import { format } from "date-fns";
import { FiChevronRight, FiCornerUpLeft } from "react-icons/fi";
import { useCategorizeRules, useExpensesStore } from "@/store/store";
import { CategorizeRule, Expense, Tag } from "@/types/types";
import { AutoCategorizeMode, computeSuggestions, normalizeDescription } from "@/utils/auto-categorize";
import { formatCurrency, parseLocalDate } from "@/utils/utils";
import { toaster } from "@/components/ui/toaster";
import { useSettingsStore } from "@/store/SettingsStore";
import { useAllGroups, useAllTags } from "@/utils/tags";
import { INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { useExpenseTrackerService } from "@/services/ServiceProvider";
import styles from "./AutoCategorizeModal.module.scss";
import { plural } from "@/utils/text";
import { applyRules, ruleMatchFromDescription } from "@/utils/categorize-rules";
import { RulesPanel } from "./RulesPanel";

type View = AutoCategorizeMode | "rules";

const RESERVED_NOTE: Record<string, string> = {
  [INCOME_GROUP]: "Will count as income, not spending.",
  [SAVINGS_GROUP]: "Will count as savings, not spending.",
};

type Cluster = {
  key: string;
  label: string;
  suggested: string;
  items: Expense[];
  total: number;
  first: Date;
  last: Date;
};

type LastAction = { originals: Expense[]; label: string; rulesBefore: CategorizeRule[] | null };

const formatSpan = (first: Date, last: Date) => {
  const a = format(first, "MMM yyyy");
  const b = format(last, "MMM yyyy");
  return a === b ? a : `${format(first, "MMM")} – ${b}`;
};

const buildClusters = (expenses: Expense[], mode: AutoCategorizeMode): Cluster[] => {
  const byKey = new Map<string, Cluster>();
  for (const s of computeSuggestions(expenses, mode)) {
    const key = `${normalizeDescription(s.expense.description)}|${s.suggested}`;
    const date = parseLocalDate(s.expense.date);
    const cluster = byKey.get(key);
    if (cluster) {
      cluster.items.push(s.expense);
      cluster.total += s.expense.amount;
      if (date < cluster.first) cluster.first = date;
      if (date > cluster.last) cluster.last = date;
    } else {
      byKey.set(key, {
        key,
        label: s.expense.description || "(no description)",
        suggested: s.suggested,
        items: [s.expense],
        total: s.expense.amount,
        first: date,
        last: date,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => b.items.length - a.items.length || b.total - a.total);
};

export const AutoCategorizeModal = () => {
  const service = useExpenseTrackerService();
  const { value: allExpenses } = useExpensesStore();
  const disabledTags = useSettingsStore("disabledTags");
  const disabledGroups = useSettingsStore("disabledGroups");
  const allTags = useAllTags();
  const allGroups = useAllGroups();

  const { rules, saveRules, updateRule, removeRule, restoreRules } = useCategorizeRules();
  const [view, setView] = useState<View>("tags");
  const mode: AutoCategorizeMode = view === "groups" ? "groups" : "tags";
  const [remember, setRemember] = useState(true);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [lastAction, setLastAction] = useState<LastAction | null>(null);
  const open = useActiveOverlay() === Overlay.AutoCategorizeModal;

  // The dialog is always mounted, so only do the (expensive) clustering while it is actually open.
  const clusters = useMemo(
    () => (open && view !== "rules" ? buildClusters(allExpenses ?? [], mode).filter((c) => !skipped.has(c.key)) : []),
    [open, view, allExpenses, mode, skipped],
  );

  const tagOptions = useMemo(() => [...allTags].sort(), [allTags]);
  const groupOptions = useMemo(() => allGroups.filter((g) => g !== INCOME_GROUP && g !== SAVINGS_GROUP), [allGroups]);
  const options = mode === "tags" ? tagOptions : groupOptions;
  const reservedOptions: string[] = mode === "groups" ? [INCOME_GROUP, SAVINGS_GROUP] : [];

  const remainingEntries = clusters.reduce((sum, c) => sum + c.items.length, 0);
  const total = remainingEntries + reviewed;

  const choiceFor = (c: Cluster) => choices[c.key] ?? c.suggested;
  const isHidden = (target: string) =>
    mode === "tags" ? disabledTags.includes(target) : disabledGroups.includes(target);

  const changeView = (next: View) => {
    setView(next);
    setSkipped(new Set());
    setChoices({});
    setExpanded(null);
    setReviewed(0);
    setLastAction(null);
  };

  const apply = useCallback(
    async (targets: { cluster: Cluster; target: string }[], label: string) => {
      const originals = targets.flatMap((t) => t.cluster.items);
      const updated = targets.flatMap(({ cluster, target }) =>
        cluster.items.map((e) => (mode === "tags" ? { ...e, tags: [target as Tag] } : { ...e, group: target })),
      );
      setBusy(true);
      const res = await service.updateBulkExpenses(
        updated.map((e) => e.id),
        updated,
      );
      setBusy(false);
      if (res.status >= 400) {
        toaster.create({ title: "Couldn't update", description: res.header, type: "error" });
        return;
      }
      if (remember) {
        saveRules(
          targets.map(({ cluster, target }) => ({
            match: ruleMatchFromDescription(cluster.label),
            field: mode === "tags" ? ("tag" as const) : ("group" as const),
            value: target,
          })),
        );
      }
      setReviewed((n) => n + originals.length);
      setExpanded(null);
      setLastAction({ originals, label, rulesBefore: remember ? rules : null });
    },
    [mode, service, remember, saveRules, rules],
  );

  const runRules = useCallback(async () => {
    const { updated } = applyRules(allExpenses ?? [], rules);
    if (updated.length === 0) return;
    const byId = new Map((allExpenses ?? []).map((e) => [e.id, e]));
    setBusy(true);
    const res = await service.updateBulkExpenses(
      updated.map((e) => e.id),
      updated,
    );
    setBusy(false);
    if (res.status >= 400) {
      toaster.create({ title: "Couldn't apply rules", description: res.header, type: "error" });
      return;
    }
    setLastAction({
      originals: updated.map((e) => byId.get(e.id) as Expense),
      label: `rules on ${plural(updated.length, "transaction", "transactions")}`,
      rulesBefore: null,
    });
  }, [allExpenses, rules, service]);

  const skip = (c: Cluster) => {
    setSkipped((prev) => new Set(prev).add(c.key));
    setReviewed((n) => n + c.items.length);
    setExpanded(null);
  };

  const undo = async () => {
    if (!lastAction) return;
    setBusy(true);
    const res = await service.updateBulkExpenses(
      lastAction.originals.map((e) => e.id),
      lastAction.originals,
    );
    setBusy(false);
    if (res.status >= 400) {
      toaster.create({ title: "Couldn't undo", description: res.header, type: "error" });
      return;
    }
    if (lastAction.rulesBefore) restoreRules(lastAction.rulesBefore);
    setReviewed((n) => Math.max(0, n - lastAction.originals.length));
    setLastAction(null);
  };

  const applicable = clusters.filter((c) => !isHidden(choiceFor(c)));

  return (
    <GenericModal overlay={Overlay.AutoCategorizeModal} fullscreen>
      <div className={styles.root}>
        <ModalHeader
          title="Auto-categorize"
          description={
            view === "rules"
              ? "Saved rules categorize new transactions for you when you import them."
              : `Finds uncategorized entries whose description matches ones you've already ${
                  mode === "tags" ? "tagged" : "grouped"
                }. Entries with the same description are grouped, so one click handles all of them.`
          }
        />

        <div className={styles.toolbar}>
          <SegmentGroup.Root size="sm" value={view} onValueChange={(e) => changeView(e.value as View)}>
            <SegmentGroup.Indicator />
            <SegmentGroup.Items
              items={[
                { value: "tags", label: "Tags" },
                { value: "groups", label: "Groups" },
                { value: "rules", label: rules.length > 0 ? `Rules (${rules.length})` : "Rules" },
              ]}
            />
          </SegmentGroup.Root>
          <span className={styles.summary}>
            {clusters.length === 0
              ? reviewed > 0
                ? `All ${plural(reviewed, "entry", "entries")} reviewed`
                : ""
              : `${plural(remainingEntries, "entry", "entries")} in ${plural(clusters.length, "group", "groups")} to review`}
          </span>
        </div>

        {view !== "rules" && total > 0 && (
          <div className={styles.progress} aria-hidden>
            <span className={styles.progressFill} style={{ width: `${(reviewed / total) * 100}%` }} />
          </div>
        )}

        {view === "rules" ? (
          <RulesPanel
            rules={rules}
            expenses={allExpenses ?? []}
            tagOptions={tagOptions}
            groupOptions={groupOptions}
            busy={busy}
            onSave={(rule) => ("id" in rule ? updateRule(rule) : saveRules([rule]))}
            onRemove={removeRule}
            onRunNow={runRules}
          />
        ) : clusters.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyTitle}>{reviewed > 0 ? "All done" : "Nothing to suggest"}</span>
            <span className={styles.emptyText}>
              {reviewed > 0
                ? "Every suggestion has been applied or skipped."
                : mode === "tags"
                  ? "No untagged expense matches the description of one you've already tagged."
                  : "No expense without a group matches the description of one that has a group."}
            </span>
          </div>
        ) : (
          <div className={styles.list}>
            {clusters.map((c) => {
              const target = choiceFor(c);
              const hidden = isHidden(target);
              const isOpen = expanded === c.key;
              return (
                <div key={c.key} className={`${styles.cluster} ${isOpen ? styles.clusterOpen : ""}`}>
                  <div className={styles.clusterRow}>
                    <button
                      className={styles.clusterInfo}
                      onClick={() => setExpanded(isOpen ? null : c.key)}
                      aria-expanded={isOpen}
                    >
                      <FiChevronRight className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ""}`} />
                      <span className={styles.clusterText}>
                        <span className={styles.clusterName}>{c.label}</span>
                        <span className={styles.clusterMeta}>
                          {plural(c.items.length, "entry", "entries")} · {formatCurrency(c.total)} ·{" "}
                          {formatSpan(c.first, c.last)}
                        </span>
                      </span>
                    </button>
                    <select
                      className={styles.targetSelect}
                      value={target}
                      onChange={(e) => setChoices((prev) => ({ ...prev, [c.key]: e.target.value }))}
                      aria-label={`${mode === "tags" ? "Tag" : "Group"} for ${c.label}`}
                    >
                      {!options.includes(target) && !reservedOptions.includes(target) && (
                        <option value={target}>{target}</option>
                      )}
                      {options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                          {o === c.suggested ? " (suggested)" : ""}
                        </option>
                      ))}
                      {reservedOptions.length > 0 && (
                        <optgroup label="Classify as">
                          {reservedOptions.map((o) => (
                            <option key={o} value={o}>
                              {o}
                              {o === c.suggested ? " (suggested)" : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <button className={styles.skipBtn} onClick={() => skip(c)} disabled={busy}>
                      Skip
                    </button>
                    <button
                      className={styles.applyBtn}
                      onClick={() => apply([{ cluster: c, target }], `${c.label} → ${target}`)}
                      disabled={busy || hidden}
                    >
                      {c.items.length > 1 ? `Apply to ${c.items.length}` : "Apply"}
                    </button>
                  </div>
                  {mode === "groups" && RESERVED_NOTE[target] && (
                    <span className={styles.reservedNote}>{RESERVED_NOTE[target]}</span>
                  )}
                  {hidden && (
                    <span className={styles.hiddenNote}>
                      {target} is hidden in Settings, so these wouldn't show up anywhere. Pick another{" "}
                      {mode === "tags" ? "tag" : "group"} or turn it back on in Settings.
                    </span>
                  )}
                  {isOpen && (
                    <div className={styles.entries}>
                      {[...c.items]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((e) => (
                          <div key={e.id} className={styles.entry}>
                            <span className={styles.entryDate}>{format(parseLocalDate(e.date), "MMM d, yyyy")}</span>
                            <span className={styles.entryDesc}>{e.description}</span>
                            <span className={styles.entryAmount}>{formatCurrency(e.amount)}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className={styles.footer}>
          <div className={styles.footerLeft}>
            {view !== "rules" && (
              <label className={styles.remember}>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember as rules for future imports
              </label>
            )}
            {lastAction && (
              <button className={styles.undoBtn} onClick={undo} disabled={busy}>
                <FiCornerUpLeft /> Undo “{lastAction.label}”
              </button>
            )}
          </div>
          <div className={styles.footerRight}>
            <Button variant="ghost" onClick={closeAllOverlays}>
              Done
            </Button>
            {view !== "rules" && applicable.length > 1 && (
              <Button
                colorPalette="blue"
                disabled={busy}
                onClick={() =>
                  apply(
                    applicable.map((c) => ({ cluster: c, target: choiceFor(c) })),
                    `${plural(applicable.reduce((s, c) => s + c.items.length, 0), "entry", "entries")}`,
                  )
                }
              >
                Apply all {applicable.reduce((s, c) => s + c.items.length, 0).toLocaleString()} suggestions
              </Button>
            )}
          </div>
        </div>
      </div>
    </GenericModal>
  );
};
