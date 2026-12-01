import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { useRsuSettlements, useBalanceSnapshots, useStocks, useGrants } from "@/store/store";
import type { BalanceSnapshot } from "@/types/types";
import { Pages } from "@/types/routes";
import { formatCurrency, formatDate } from "@/utils/utils";
import { computeRsuPortfolioValue } from "@/utils/rsu-forecast";
import { Sparkline } from "@/components/Sparkline/Sparkline";
import { GenericPage } from "@/components/GenericPage/GenericPage";
import {
  NumberInput,
  RecordActions,
  RecordField,
  RecordFields,
  RecordList,
  RecordRow,
  RecordSection,
  recordInputClass,
} from "@/components/RecordList/RecordList";
import {
  groupByAccountSorted,
  computeAccountDelta,
  computeNetWorthTimeSeries,
  type AccountHistory,
} from "./accountsPageUtils";
import styles from "./Accounts.module.scss";

type AccountType = "asset" | "debt";

type EntryForm = { id: string | null; balance: number; date: string; notes: string };

type NewAccountForm = { name: string; type: AccountType; balance: number; date: string; notes: string };

const CONFIRM_MS = 3000;
const today = () => format(new Date(), "yyyy-MM-dd");
const emptyEntry = (): EntryForm => ({ id: null, balance: 0, date: today(), notes: "" });
const emptyAccount = (): NewAccountForm => ({ name: "", type: "asset", balance: 0, date: today(), notes: "" });

const accountType = (history: AccountHistory): AccountType => (history.snapshots[0]?.type === "debt" ? "debt" : "asset");

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const HistoryItem = ({
  snapshot,
  isDebt,
  editing,
  onEdit,
  onDelete,
}: {
  snapshot: BalanceSnapshot;
  isDebt: boolean;
  editing: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) => {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);

  return (
    <div className={`${styles.historyItem} ${editing ? styles.historyItemEditing : ""}`}>
      <span className={styles.historyDate}>{formatDate(snapshot.date)}</span>
      <span className={styles.historyNotes}>{snapshot.notes}</span>
      <span className={`${styles.historyBalance} ${isDebt ? styles.debtColor : ""}`}>
        {formatCurrency(Math.abs(snapshot.balance))}
      </span>
      <button className={styles.linkBtn} onClick={onEdit}>
        Edit
      </button>
      <button
        className={confirming ? styles.linkDangerConfirm : styles.linkDanger}
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
      >
        {confirming ? "Confirm?" : "Delete"}
      </button>
    </div>
  );
};

export function Accounts() {
  const navigate = useNavigate();
  const { settlements } = useRsuSettlements();
  const { snapshots, addSnapshot, updateSnapshot, removeSnapshot, removeSnapshots } = useBalanceSnapshots();
  const { stocks } = useStocks();
  const { grants } = useGrants();

  const [expanded, setExpanded] = useState<string | null>(null);
  const [entry, setEntry] = useState<EntryForm>(emptyEntry);
  const [newAccount, setNewAccount] = useState<NewAccountForm | null>(null);

  const stockMap = useMemo(() => new Map(stocks.map((s) => [s.id, s])), [stocks]);
  const grantMap = useMemo(() => new Map(grants.map((g) => [g.id, g])), [grants]);
  const rsuValue = useMemo(
    () => computeRsuPortfolioValue(settlements, grantMap, stockMap),
    [settlements, grantMap, stockMap],
  );

  const accounts = useMemo(() => {
    const all = groupByAccountSorted(snapshots);
    const balance = (a: AccountHistory) => Math.abs(a.snapshots[0]?.balance ?? 0);
    return [
      ...all.filter((a) => accountType(a) === "asset").sort((a, b) => balance(b) - balance(a)),
      ...all.filter((a) => accountType(a) === "debt").sort((a, b) => balance(b) - balance(a)),
    ];
  }, [snapshots]);

  const totals = useMemo(() => {
    let assets = rsuValue;
    let debts = 0;
    for (const a of accounts) {
      const latest = a.snapshots[0]?.balance ?? 0;
      if (accountType(a) === "debt") debts += Math.abs(latest);
      else assets += latest;
    }
    return { assets, debts, net: assets - debts };
  }, [accounts, rsuValue]);

  const debts = useMemo(() => snapshots.filter((s) => s.type === "debt"), [snapshots]);
  const netWorthSeries = useMemo(() => computeNetWorthTimeSeries(snapshots, debts), [snapshots, debts]);

  const debtCount = accounts.filter((a) => accountType(a) === "debt").length;
  const assetCount = accounts.length - debtCount;

  const toggleAccount = (name: string) => {
    setNewAccount(null);
    setEntry(emptyEntry());
    setExpanded((cur) => (cur === name ? null : name));
  };

  const saveEntry = (history: AccountHistory) => {
    const type = accountType(history);
    const snapshot: BalanceSnapshot = {
      id: entry.id ?? "",
      accountName: history.name,
      date: entry.date,
      balance: entry.balance,
      notes: entry.notes,
      type,
    };
    if (entry.id) updateSnapshot(entry.id, snapshot);
    else addSnapshot(snapshot);
    setEntry(emptyEntry());
  };

  const saveNewAccount = () => {
    if (!newAccount || !newAccount.name.trim() || !newAccount.date) return;
    addSnapshot({
      id: "",
      accountName: newAccount.name.trim(),
      date: newAccount.date,
      balance: newAccount.balance,
      notes: newAccount.notes,
      type: newAccount.type,
    });
    setNewAccount(null);
  };

  const existingNames = new Set(accounts.map((a) => a.name.toLowerCase()));
  const newNameTaken = !!newAccount && existingNames.has(newAccount.name.trim().toLowerCase());

  return (
    <GenericPage title="Accounts" hasRange={false} needsData={false}>
      <div className={styles.page}>
        {(accounts.length > 0 || rsuValue > 0) && (
          <div className={styles.summaryRow}>
            <div className={styles.summaryCard}>
              <span className={styles.summaryCardTitle}>Net worth</span>
              <span className={`${styles.netWorthValue} ${totals.net < 0 ? styles.debtColor : styles.positiveColor}`}>
                {formatCurrency(totals.net)}
              </span>
              <span className={styles.summaryCaption}>
                {formatCurrency(totals.assets)} assets − {formatCurrency(totals.debts)} debts
              </span>
            </div>
            <div className={styles.summaryCard}>
              <span className={styles.summaryCardTitle}>Assets</span>
              <span className={`${styles.summaryValue} ${totals.assets > 0 ? styles.positiveColor : ""}`}>
                {formatCurrency(totals.assets)}
              </span>
              <span className={styles.summaryCaption}>
                {plural(assetCount, "account", "accounts")}
                {rsuValue > 0 ? ` · includes ${formatCurrency(rsuValue)} in RSUs` : ""}
              </span>
            </div>
            <div className={styles.summaryCard}>
              <span className={styles.summaryCardTitle}>Debts</span>
              <span className={`${styles.summaryValue} ${totals.debts > 0 ? styles.debtColor : ""}`}>
                {formatCurrency(totals.debts)}
              </span>
              <span className={styles.summaryCaption}>{plural(debtCount, "account", "accounts")}</span>
            </div>
          </div>
        )}

        <RecordSection
          title="Accounts"
          description="Your savings, investments, loans and cards. Update a balance whenever you check it — the history builds your net worth over time."
          addLabel="Add account"
          onAdd={() => {
            setExpanded(null);
            setNewAccount(emptyAccount());
          }}
        >
          <RecordList empty="Add an account to start tracking your net worth.">
            {newAccount && (
              <RecordRow title="New account" expanded onToggle={() => setNewAccount(null)}>
                <RecordFields>
                  <RecordField
                    label="Name"
                    wide
                    error={newNameTaken}
                    hint={newNameTaken ? "That account already exists — open it to update its balance." : undefined}
                  >
                    <input
                      className={recordInputClass}
                      autoFocus
                      value={newAccount.name}
                      placeholder="e.g. 401(k) – Fidelity"
                      onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                    />
                  </RecordField>
                  <RecordField label="Type">
                    <select
                      className={recordInputClass}
                      value={newAccount.type}
                      onChange={(e) => setNewAccount({ ...newAccount, type: e.target.value as AccountType })}
                    >
                      <option value="asset">Asset (savings, investments)</option>
                      <option value="debt">Debt (loan, credit card)</option>
                    </select>
                  </RecordField>
                  <RecordField label={newAccount.type === "debt" ? "Amount owed" : "Balance"}>
                    <NumberInput value={newAccount.balance} onChange={(n) => setNewAccount({ ...newAccount, balance: n })} />
                  </RecordField>
                  <RecordField label="As of">
                    <input
                      className={recordInputClass}
                      type="date"
                      value={newAccount.date}
                      onChange={(e) => setNewAccount({ ...newAccount, date: e.target.value })}
                    />
                  </RecordField>
                  <RecordField label="Notes (optional)">
                    <input
                      className={recordInputClass}
                      value={newAccount.notes}
                      onChange={(e) => setNewAccount({ ...newAccount, notes: e.target.value })}
                    />
                  </RecordField>
                </RecordFields>
                <RecordActions
                  onCancel={() => setNewAccount(null)}
                  onSave={saveNewAccount}
                  saveLabel="Add account"
                  saveDisabled={!newAccount.name.trim() || !newAccount.date || newNameTaken}
                />
              </RecordRow>
            )}
            {accounts.map((history) => {
              const latest = history.snapshots[0];
              const isDebt = accountType(history) === "debt";
              const delta = computeAccountDelta(latest, history.snapshots[1]);
              const isOpen = expanded === history.name;
              const deltaPct = delta ? Math.round(Math.abs(delta.pct)) : 0;
              const deltaIsGood = delta ? (isDebt ? !delta.isUp : delta.isUp) : false;
              const deltaNode = delta ? (
                deltaPct === 0 ? (
                  <>0% since previous</>
                ) : (
                  <span className={deltaIsGood ? styles.deltaUp : styles.deltaDown}>
                    {delta.isUp ? "↑" : "↓"} {deltaPct}% since previous
                  </span>
                )
              ) : null;
              return (
                <RecordRow
                  key={history.name}
                  title={history.name}
                  summary={
                    <>
                      {isDebt ? "Debt" : "Asset"} · updated {formatDate(latest.date)}
                      {deltaNode && <> · {deltaNode}</>}
                    </>
                  }
                  trailing={
                    <span className={isDebt ? styles.debtColor : undefined}>{formatCurrency(Math.abs(latest.balance))}</span>
                  }
                  expanded={isOpen}
                  onToggle={() => toggleAccount(history.name)}
                >
                  <span className={styles.subheading}>
                    {entry.id ? `Edit the ${formatDate(entry.date)} entry` : "Update balance"}
                  </span>
                  <RecordFields>
                    <RecordField label={isDebt ? "Amount owed" : "Balance"}>
                      <NumberInput autoFocus value={entry.balance} onChange={(n) => setEntry({ ...entry, balance: n })} />
                    </RecordField>
                    <RecordField label="As of">
                      <input
                        className={recordInputClass}
                        type="date"
                        value={entry.date}
                        onChange={(e) => setEntry({ ...entry, date: e.target.value })}
                      />
                    </RecordField>
                    <RecordField label="Notes (optional)">
                      <input
                        className={recordInputClass}
                        value={entry.notes}
                        onChange={(e) => setEntry({ ...entry, notes: e.target.value })}
                      />
                    </RecordField>
                  </RecordFields>
                  <RecordActions
                    onDelete={() => {
                      removeSnapshots(history.snapshots.map((s) => s.id));
                      setExpanded(null);
                    }}
                    deleteLabel="Delete account"
                    deleteConfirmLabel={`Delete all ${plural(history.snapshots.length, "entry", "entries")}?`}
                    onCancel={entry.id ? () => setEntry(emptyEntry()) : () => toggleAccount(history.name)}
                    onSave={() => saveEntry(history)}
                    saveLabel={entry.id ? "Save entry" : "Update balance"}
                    saveDisabled={!entry.date}
                  />
                  <div className={styles.history}>
                    <span className={styles.subheading}>
                      History · {plural(history.snapshots.length, "entry", "entries")}
                    </span>
                    {history.snapshots.map((s) => (
                      <HistoryItem
                        key={s.id}
                        snapshot={s}
                        isDebt={isDebt}
                        editing={entry.id === s.id}
                        onEdit={() => setEntry({ id: s.id, balance: s.balance, date: s.date, notes: s.notes ?? "" })}
                        onDelete={() => {
                          removeSnapshot(s.id);
                          if (entry.id === s.id) setEntry(emptyEntry());
                        }}
                      />
                    ))}
                  </div>
                </RecordRow>
              );
            })}
            {rsuValue > 0 && (
              <RecordRow
                title="RSU holdings"
                summary="From your RSU records"
                trailing={formatCurrency(rsuValue)}
                expanded={false}
                onToggle={() => navigate(Pages.RSU)}
              />
            )}
          </RecordList>
        </RecordSection>

        {snapshots.length >= 2 && (
          <section className={styles.chartSection}>
            <span className={styles.sectionTitle}>Net worth over time</span>
            <div className={styles.chartCard}>
              <Sparkline data={netWorthSeries} color="var(--fg-success)" showLabels="auto" />
            </div>
          </section>
        )}
      </div>
    </GenericPage>
  );
}
