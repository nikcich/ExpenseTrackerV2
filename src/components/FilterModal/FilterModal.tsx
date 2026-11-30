import { closeAllOverlays, Overlay, useActiveOverlay } from "@/store/OverlayStore";
import { GenericModal } from "../GenericModal/GenericModal";
import { ModalHeader } from "../GenericModal/ModalHeader";
import { Button } from "@chakra-ui/react";
import { useEffect, useMemo, useState } from "react";
import {
  FILTER_FIELDS,
  FilterField,
  FilterOperatorDef,
  FilterRule,
  getFieldDef,
  getOperatorDef,
  matchesRules,
  TYPE_OPTIONS_LIST,
} from "@/utils/custom-filter";
import { setFilterRules, useFilterRules } from "@/store/FilterStore";
import { useNavFilter, clearNavFilter } from "@/store/NavFilterStore";
import { useAllTagsOptions, useAllGroups } from "@/utils/tags";
import { useExpensesStore } from "@/store/store";
import { FiMinus, FiPlus } from "react-icons/fi";
import { MultiSelectInput } from "../ExpenseForm/MultiSelectInput";
import styles from "./FilterModal.module.scss";

let ruleCounter = 0;
const newRuleId = () => `rule_${++ruleCounter}`;

const FIELD_ORDER: FilterField[] = ["description", "amount", "date", "tags", "group", "type", "text"];
const FIELD_LABELS: Partial<Record<FilterField, string>> = { text: "Any text" };

const needsValue = (op: FilterOperatorDef | undefined) => !!op && !["empty", "notEmpty"].includes(op.id);

const isComplete = (rule: FilterRule): boolean => {
  const op = getOperatorDef(rule.field, rule.operator);
  if (!needsValue(op)) return true;
  if (Array.isArray(rule.value)) return rule.value.length > 0;
  return String(rule.value).trim() !== "";
};

type Match = "AND" | "OR" | "MIXED";

const matchModeOf = (rules: FilterRule[]): Match => {
  const conjunctions = new Set(rules.slice(1).map((r) => r.conjunction));
  if (conjunctions.size > 1) return "MIXED";
  return conjunctions.has("OR") ? "OR" : "AND";
};

function makeDefaultRule(conjunction: "AND" | "OR" = "AND"): FilterRule {
  return { id: newRuleId(), conjunction, negate: false, field: "description", operator: "contains", value: "" };
}

const fieldOptions = (field: FilterField, allGroups: string[]) =>
  field === "group" ? allGroups : field === "type" ? TYPE_OPTIONS_LIST : [];

const ValueEditor = ({
  rule,
  op,
  allTags,
  allGroups,
  onChange,
}: {
  rule: FilterRule;
  op: FilterOperatorDef | undefined;
  allTags: { value: string; label: string }[];
  allGroups: string[];
  onChange: (value: string | number | string[]) => void;
}) => {
  if (!op || !needsValue(op)) return <span className={styles.valueSpacer} />;

  switch (op.valueKind) {
    case "number":
      return (
        <input
          className={styles.input}
          inputMode="decimal"
          placeholder="0.00"
          value={String(rule.value)}
          onChange={(e) => {
            const next = e.target.value.trim();
            if (/^-?\d*\.?\d*$/.test(next)) onChange(next);
          }}
        />
      );
    case "date":
      return (
        <input type="date" className={styles.input} value={String(rule.value)} onChange={(e) => onChange(e.target.value)} />
      );
    case "text":
      return (
        <input
          className={styles.input}
          value={String(rule.value)}
          placeholder={rule.field === "text" ? "Description, tag, group or amount" : "Text"}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "select": {
      const options = fieldOptions(rule.field, allGroups);
      return (
        <select className={styles.input} value={String(rule.value)} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }
    case "multiSelect":
      return (
        <div className={styles.tagPicker}>
          <MultiSelectInput
            options={allTags}
            value={allTags.filter((t) => (rule.value as string[]).includes(t.value))}
            onChange={onChange}
            label=""
            placeholder="Choose tags"
          />
        </div>
      );
    default:
      return null;
  }
};

const RuleRow = ({
  rule,
  allTags,
  allGroups,
  canRemove,
  onChange,
  onValueChange,
  onRemove,
}: {
  rule: FilterRule;
  allTags: { value: string; label: string }[];
  allGroups: string[];
  canRemove: boolean;
  onChange: (patch: Partial<FilterRule>) => void;
  onValueChange: (value: string | number | string[]) => void;
  onRemove: () => void;
}) => {
  const fieldDef = getFieldDef(rule.field) ?? getFieldDef("description")!;
  const op = getOperatorDef(rule.field, rule.operator) ?? fieldDef.operators[0];
  const incomplete = !isComplete(rule);

  return (
    <div className={`${styles.rule} ${incomplete ? styles.ruleIncomplete : ""}`}>
      {rule.negate && (
        <button
          type="button"
          className={styles.notToggle}
          title="This rule is inverted. Click to stop inverting it."
          onClick={() => onChange({ negate: false })}
        >
          Not
        </button>
      )}
      <select
        className={`${styles.input} ${styles.fieldSelect}`}
        value={rule.field}
        onChange={(e) => onChange({ field: e.target.value as FilterField })}
      >
        {FIELD_ORDER.map((id) => {
          const def = FILTER_FIELDS.find((f) => f.id === id);
          return def ? (
            <option key={id} value={id}>
              {FIELD_LABELS[id] ?? def.label}
            </option>
          ) : null;
        })}
      </select>
      <select
        className={`${styles.input} ${styles.opSelect}`}
        value={rule.operator}
        onChange={(e) => onChange({ operator: e.target.value })}
      >
        {fieldDef.operators.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <ValueEditor rule={rule} op={op} allTags={allTags} allGroups={allGroups} onChange={onValueChange} />
      <button
        type="button"
        className={styles.removeBtn}
        onClick={onRemove}
        disabled={!canRemove}
        aria-label="Remove rule"
        title="Remove rule"
      >
        <FiMinus />
      </button>
    </div>
  );
};

export const FilterModal = () => {
  const active = useActiveOverlay();
  const isOpen = active === Overlay.FilterModal;
  const rules = useFilterRules();
  const navFilter = useNavFilter();
  const allTags = useAllTagsOptions();
  const allGroups = useAllGroups();
  const { value: allExpenses } = useExpensesStore();

  const [draft, setDraft] = useState<FilterRule[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let active = JSON.parse(JSON.stringify(rules)) as FilterRule[];
    if (navFilter && navFilter.rules.length > 0) {
      active = [
        ...active,
        ...(JSON.parse(JSON.stringify(navFilter.rules)) as FilterRule[]),
      ];
    }
    setDraft(active.length > 0 ? active : [makeDefaultRule()]);
  }, [isOpen]);

  const completeRules = useMemo(() => draft.filter(isComplete), [draft]);
  const matchCount = useMemo(
    () => (allExpenses ? allExpenses.filter((e) => matchesRules(completeRules, e)).length : 0),
    [allExpenses, completeRules],
  );
  const matchMode = matchModeOf(draft);

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    setDraft((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (patch.field && patch.field !== r.field) {
          const newField = patch.field as FilterField;
          const firstOp = getFieldDef(newField)?.operators[0] ?? getFieldDef("amount")!.operators[0];
          return {
            ...r,
            ...patch,
            field: newField,
            operator: firstOp.id,
            value: firstOp.valueKind === "multiSelect" ? [] : "",
          };
        }
        return { ...r, ...patch };
      })
    );
  };

  const updateValue = (id: string, value: string | number | string[]) => {
    setDraft((prev) => prev.map((r) => (r.id === id ? { ...r, value } : r)));
  };

  const addRule = () => {
    setDraft((prev) => [...prev, makeDefaultRule(matchMode === "OR" ? "OR" : "AND")]);
  };

  const setMatchMode = (mode: "AND" | "OR") => {
    setDraft((prev) => prev.map((r) => ({ ...r, conjunction: mode })));
  };

  const removeRule = (id: string) => {
    setDraft((prev) =>
      prev.length === 1 ? [makeDefaultRule()] : prev.filter((r) => r.id !== id)
    );
  };

  const handleApply = () => {
    setFilterRules(completeRules);
    clearNavFilter();
    closeAllOverlays();
  };

  const handleClear = () => {
    setFilterRules([]);
    clearNavFilter();
    closeAllOverlays();
  };

  return (
    <GenericModal overlay={Overlay.FilterModal}>
      <ModalHeader
        title="Filter transactions"
        description="Only transactions matching these rules are shown. Rules from a chart or another page appear here too, so you can adjust them."
      />

      <div className={styles.matchLine}>
        Show transactions that match
        <select
          className={`${styles.input} ${styles.matchSelect}`}
          value={matchMode}
          onChange={(e) => setMatchMode(e.target.value as "AND" | "OR")}
          disabled={draft.length < 2}
        >
          <option value="AND">all</option>
          <option value="OR">any</option>
          {matchMode === "MIXED" && (
            <option value="MIXED" disabled>
              a mix
            </option>
          )}
        </select>
        of these rules:
      </div>

      <div className={styles.ruleList}>
        {draft.map((rule) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            allTags={allTags}
            allGroups={allGroups}
            canRemove={draft.length > 1 || isComplete(rule)}
            onChange={(patch) => updateRule(rule.id, patch)}
            onValueChange={(value) => updateValue(rule.id, value)}
            onRemove={() => removeRule(rule.id)}
          />
        ))}
      </div>

      <button type="button" className={styles.addBtn} onClick={addRule}>
        <FiPlus /> Add rule
      </button>

      <div className={styles.footer}>
        <Button variant="ghost" onClick={handleClear}>
          Clear all
        </Button>
        <div className={styles.footerRight}>
          <Button variant="ghost" onClick={closeAllOverlays}>
            Cancel
          </Button>
          <Button data-primary="true" colorPalette="blue" onClick={handleApply}>
            {completeRules.length === 0
              ? "Show all transactions"
              : `Show ${matchCount.toLocaleString()} ${matchCount === 1 ? "transaction" : "transactions"}`}
          </Button>
        </div>
      </div>
    </GenericModal>
  );
};
