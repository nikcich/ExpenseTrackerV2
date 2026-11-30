import { Button, SegmentGroup } from "@chakra-ui/react";
import { useCallback, useState, type ReactNode } from "react";
import { format, parse } from "date-fns";
import { Expense, Tag } from "@/types/types";
import { MultiSelectInput } from "./MultiSelectInput";
import { useAllGroups, useAllTagsOptions } from "@/utils/tags";
import { getExpenseKind, INCOME_GROUP, SAVINGS_GROUP, type ExpenseKind } from "@/utils/expense-utils";
import { preventDoubleClick, SHORTCUT_COOLDOWN } from "@/utils/utils";
import styles from "./ExpenseForm.module.scss";

const NUMBER_PATTERN = /^-?\d*\.?\d*$/;

const KIND_LABELS: Record<ExpenseKind, string> = { expense: "Expense", income: "Income", savings: "Savings" };

const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((t) => b.includes(t));

export const ExpenseForm = ({
  expense,
  onSubmit,
  onCancel,
  type = "edit",
  cancelLabel = "Cancel",
  extraActions,
}: {
  expense: Expense | undefined;
  onSubmit: (partial: Partial<Expense>) => void;
  onCancel: () => void;
  type: "edit" | "create";
  cancelLabel?: string;
  extraActions?: ReactNode;
}) => {
  const initialKind: ExpenseKind = expense ? getExpenseKind(expense) : "expense";
  const initialGroup = expense?.group && expense.group !== INCOME_GROUP && expense.group !== SAVINGS_GROUP ? expense.group : "";

  const [kind, setKind] = useState<ExpenseKind>(initialKind);
  const [date, setDate] = useState(expense?.date ? format(new Date(expense.date), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd"));
  const [amountText, setAmountText] = useState(expense ? String(expense.amount) : "");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [tags, setTags] = useState<string[]>(expense?.tags ?? []);
  const [group, setGroup] = useState(initialGroup);

  const ALL_TAGS_OPTIONS = useAllTagsOptions();
  const ALL_GROUPS = useAllGroups().filter((g) => g !== INCOME_GROUP && g !== SAVINGS_GROUP);

  const amount = Number(amountText);
  const resolvedGroup =
    kind === "income" ? INCOME_GROUP : kind === "savings" ? SAVINGS_GROUP : group.trim() || undefined;

  const missing = !description.trim()
    ? "Add a description"
    : !amountText || Number.isNaN(amount) || amount === 0
      ? "Enter an amount"
      : !date
        ? "Pick a date"
        : null;

  const dirty =
    !expense ||
    date !== format(new Date(expense.date), "yyyy-MM-dd") ||
    amount !== expense.amount ||
    description !== expense.description ||
    !sameTags(tags, expense.tags) ||
    resolvedGroup !== expense.group;

  const submit = useCallback(
    preventDoubleClick((partial: Partial<Expense>) => onSubmit(partial), SHORTCUT_COOLDOWN),
    [onSubmit],
  );

  const handleSubmit = () => {
    if (missing || !dirty) return;
    submit({
      date: format(parse(date, "yyyy-MM-dd", new Date()), "yyyy-MM-dd'T'HH:mm:ss"),
      amount,
      description: description.trim(),
      tags: tags as Tag[],
      group: resolvedGroup,
    });
  };

  const submitLabel = type === "create" ? `Add ${KIND_LABELS[kind].toLowerCase()}` : "Save";

  return (
    <div className={styles.form}>
      <SegmentGroup.Root value={kind} onValueChange={(e) => setKind(e.value as ExpenseKind)} size="sm">
        <SegmentGroup.Indicator />
        <SegmentGroup.Items
          items={(["expense", "income", "savings"] as ExpenseKind[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
        />
      </SegmentGroup.Root>

      <label className={styles.amountField}>
        <span className={styles.currency}>$</span>
        <input
          className={styles.amountInput}
          inputMode="decimal"
          autoFocus
          placeholder="0.00"
          aria-label="Amount"
          value={amountText}
          onChange={(e) => {
            const next = e.target.value.trim();
            if (NUMBER_PATTERN.test(next)) setAmountText(next);
          }}
        />
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Description</span>
        <input
          className={styles.input}
          value={description}
          placeholder={kind === "income" ? "e.g. Paycheck" : kind === "savings" ? "e.g. Transfer to savings" : "e.g. Groceries at Trader Joe's"}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
        />
      </label>

      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>Date</span>
          <input className={styles.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {kind === "expense" && (
          <label className={styles.field}>
            <span className={styles.label}>Group (optional)</span>
            <input
              className={styles.input}
              value={group}
              placeholder="e.g. Japan Trip"
              list="expense-form-groups"
              onChange={(e) => setGroup(e.target.value)}
            />
            <datalist id="expense-form-groups">
              {ALL_GROUPS.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
        )}
      </div>

      <div className={styles.tags}>
        <MultiSelectInput
          options={ALL_TAGS_OPTIONS}
          value={ALL_TAGS_OPTIONS.filter((o) => tags.includes(o.value))}
          onChange={setTags}
          label="Tags"
          placeholder={kind === "expense" ? "e.g. Food" : "Optional"}
        />
      </div>

      {kind !== "expense" && (
        <span className={styles.note}>
          {kind === "income"
            ? "Counted as income, not spending. It's stored in the Income group."
            : "Counted as savings, not spending. It's stored in the Savings group."}
        </span>
      )}

      <div className={styles.footer}>
        <div className={styles.footerLeft}>
          {extraActions}
          {missing && <span className={styles.missing}>{missing}</span>}
          {!missing && type === "edit" && !dirty && <span className={styles.missing}>No changes yet</span>}
        </div>
        <div className={styles.footerRight}>
          <Button variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button data-primary="true" colorPalette="blue" onClick={handleSubmit} disabled={!!missing || !dirty}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
