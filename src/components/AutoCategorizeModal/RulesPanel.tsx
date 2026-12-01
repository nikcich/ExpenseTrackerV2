import { useCallback, useMemo } from "react";
import { Button } from "@chakra-ui/react";
import {
  RecordActions,
  RecordField,
  RecordFields,
  RecordList,
  RecordRow,
  recordInputClass,
  useRecordEditor,
} from "@/components/RecordList/RecordList";
import type { CategorizeRule, CategorizeRuleField, Expense } from "@/types/types";
import { applyRules, normalizeRuleMatch, ruleMatches } from "@/utils/categorize-rules";
import { INCOME_GROUP, SAVINGS_GROUP } from "@/utils/expense-utils";
import { plural } from "@/utils/text";
import styles from "./AutoCategorizeModal.module.scss";

const FIELD_LABEL: Record<CategorizeRuleField, string> = { tag: "Tag", group: "Group" };

const describeValue = (rule: Pick<CategorizeRule, "field" | "value">) => {
  if (rule.field === "group" && rule.value === INCOME_GROUP) return "Income (counts as income)";
  if (rule.field === "group" && rule.value === SAVINGS_GROUP) return "Savings (counts as savings)";
  return rule.value;
};

export const RulesPanel = ({
  rules,
  expenses,
  tagOptions,
  groupOptions,
  busy,
  onSave,
  onRemove,
  onRunNow,
}: {
  rules: CategorizeRule[];
  expenses: Expense[];
  tagOptions: string[];
  groupOptions: string[];
  busy: boolean;
  onSave: (rule: CategorizeRule | Omit<CategorizeRule, "id" | "createdAt">) => void;
  onRemove: (id: string) => void;
  onRunNow: () => void;
}) => {
  const empty = useCallback((): Partial<CategorizeRule> => ({ match: "", field: "tag", value: "" }), []);
  const { editingId, isNew, form, patch, startNew, toggle, close } = useRecordEditor<CategorizeRule>(empty);

  const pending = useMemo(() => applyRules(expenses, rules), [expenses, rules]);
  const matchCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const rule of rules) counts.set(rule.id, expenses.filter((e) => ruleMatches(rule, e.description)).length);
    return counts;
  }, [expenses, rules]);

  const options = form.field === "group" ? [...groupOptions, INCOME_GROUP, SAVINGS_GROUP] : tagOptions;
  const valid = normalizeRuleMatch(form.match ?? "").length > 0 && Boolean(form.value);

  const save = () => {
    if (!valid || !form.field || !form.value || !form.match) return;
    const base = { match: form.match.trim(), field: form.field, value: form.value };
    onSave(isNew ? base : { ...(form as CategorizeRule), ...base });
    close();
  };

  const editor = (
    <>
      <RecordFields>
        <RecordField label="Description contains" hint="Matches whole words, ignoring case and punctuation" wide>
          <input
            className={recordInputClass}
            autoFocus
            value={form.match ?? ""}
            placeholder="e.g. starbucks"
            onChange={(e) => patch({ match: e.target.value })}
          />
        </RecordField>
        <RecordField label="Set">
          <select
            className={recordInputClass}
            value={form.field}
            onChange={(e) => patch({ field: e.target.value as CategorizeRuleField, value: "" })}
          >
            <option value="tag">Tag</option>
            <option value="group">Group</option>
          </select>
        </RecordField>
        <RecordField label={form.field === "group" ? "Group" : "Tag"}>
          <select className={recordInputClass} value={form.value ?? ""} onChange={(e) => patch({ value: e.target.value })}>
            <option value="" disabled>
              Choose…
            </option>
            {form.value && !options.includes(form.value) && <option value={form.value}>{form.value}</option>}
            {options.map((o) => (
              <option key={o} value={o}>
                {describeValue({ field: form.field ?? "tag", value: o })}
              </option>
            ))}
          </select>
        </RecordField>
      </RecordFields>
      <RecordActions
        onDelete={isNew ? undefined : () => {
          if (form.id) onRemove(form.id);
          close();
        }}
        onCancel={close}
        onSave={save}
        saveLabel={isNew ? "Add rule" : "Save"}
        saveDisabled={!valid}
      />
    </>
  );

  return (
    <div className={styles.rules}>
      <div className={styles.rulesIntro}>
        <span className={styles.rulesText}>
          Rules fill in a tag or group whenever you import transactions. They only fill empty fields, so they never
          change a category you set yourself. Choices you apply in Tags or Groups are saved here automatically.
        </span>
        <div className={styles.rulesButtons}>
          <Button size="sm" variant="outline" onClick={startNew}>
            Add rule
          </Button>
          <Button size="sm" colorPalette="blue" disabled={busy || pending.updated.length === 0} onClick={onRunNow}>
            {pending.updated.length === 0
              ? "Nothing to apply"
              : `Apply to ${plural(pending.updated.length, "transaction", "transactions")}`}
          </Button>
        </div>
      </div>
      <div className={styles.rulesList}>
        {isNew && (
          <RecordList>
            <RecordRow title="New rule" expanded>
              {editor}
            </RecordRow>
          </RecordList>
        )}
        <RecordList empty="No rules yet. Apply a suggestion in Tags or Groups, or add one here.">
          {rules.map((rule) => (
            <RecordRow
              key={rule.id}
              title={`“${rule.match}”`}
              summary={`${FIELD_LABEL[rule.field]} → ${describeValue(rule)}`}
              trailing={plural(matchCount.get(rule.id) ?? 0, "match", "matches")}
              expanded={editingId === rule.id}
              onToggle={() => toggle(rule)}
            >
              {editor}
            </RecordRow>
          ))}
        </RecordList>
      </div>
    </div>
  );
};
