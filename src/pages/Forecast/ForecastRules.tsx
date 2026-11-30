import type { ReactNode } from "react";
import {
  NumberInput,
  RecordActions,
  RecordField,
  RecordFields,
  RecordRow,
  recordInputClass,
} from "@/components/RecordList/RecordList";
import type { ExpenseRule, IncomeRule, PayPeriod } from "@/utils/cash-flow-forecast";
import { describeExpense, describeIncome, PERIOD_OPTIONS } from "./forecastText";

const RuleShell = ({
  title,
  summary,
  expanded,
  onToggle,
  onDelete,
  children,
}: {
  title: string;
  summary: string;
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  children: ReactNode;
}) => (
  <RecordRow title={title} summary={summary} expanded={expanded} onToggle={onToggle}>
    <RecordFields>{children}</RecordFields>
    <RecordActions onDelete={onDelete} onSave={onToggle} saveLabel="Done" />
  </RecordRow>
);

export const IncomeRuleRow = ({
  rule,
  expanded,
  onToggle,
  onChange,
  onDelete,
}: {
  rule: IncomeRule;
  expanded: boolean;
  onToggle: () => void;
  onChange: (field: keyof IncomeRule, value: string | number) => void;
  onDelete: () => void;
}) => (
  <RuleShell
    title={rule.name || "Income"}
    summary={describeIncome(rule)}
    expanded={expanded}
    onToggle={onToggle}
    onDelete={onDelete}
  >
    <RecordField label="Name" wide>
      <input
        className={recordInputClass}
        autoFocus={!rule.name}
        value={rule.name ?? ""}
        placeholder="e.g. Salary"
        onChange={(e) => onChange("name", e.target.value)}
      />
    </RecordField>
    <RecordField label="Amount">
      <NumberInput value={rule.amount} onChange={(n) => onChange("amount", n)} />
    </RecordField>
    <RecordField label="How often">
      <select
        className={recordInputClass}
        value={rule.payPeriod}
        onChange={(e) => onChange("payPeriod", e.currentTarget.value as PayPeriod)}
      >
        {PERIOD_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </RecordField>
    {rule.payPeriod === "semimonthly" ? (
      <>
        <RecordField label="First payday of the month">
          <NumberInput
            integer
            value={rule.semimonthlyPayday1}
            onChange={(n) => onChange("semimonthlyPayday1", Math.min(31, Math.max(1, n)))}
            placeholder="1"
          />
        </RecordField>
        <RecordField label="Second payday">
          <NumberInput
            integer
            value={rule.semimonthlyPayday2}
            onChange={(n) => onChange("semimonthlyPayday2", Math.min(31, Math.max(1, n)))}
            placeholder="15"
          />
        </RecordField>
      </>
    ) : (
      <RecordField label="First payday">
        <input
          className={recordInputClass}
          type="date"
          value={rule.firstPaycheckDate}
          onChange={(e) => onChange("firstPaycheckDate", e.target.value)}
        />
      </RecordField>
    )}
    <RecordField label="Ends (optional)">
      <input
        className={recordInputClass}
        type="date"
        value={rule.endDate ?? ""}
        onChange={(e) => onChange("endDate", e.target.value)}
      />
    </RecordField>
  </RuleShell>
);

export const ExpenseRuleRow = ({
  rule,
  expanded,
  tagListId,
  onToggle,
  onChange,
  onDelete,
}: {
  rule: ExpenseRule;
  expanded: boolean;
  tagListId: string;
  onToggle: () => void;
  onChange: (field: keyof ExpenseRule, value: string | number) => void;
  onDelete: () => void;
}) => (
  <RuleShell
    title={rule.name || "Expense"}
    summary={describeExpense(rule)}
    expanded={expanded}
    onToggle={onToggle}
    onDelete={onDelete}
  >
    <RecordField label="Name" wide>
      <input
        className={recordInputClass}
        autoFocus={!rule.name}
        list={tagListId}
        value={rule.name ?? ""}
        placeholder="A tag or group, e.g. Rent"
        onChange={(e) => onChange("name", e.target.value)}
      />
    </RecordField>
    <RecordField label="Amount">
      <NumberInput value={rule.amount} onChange={(n) => onChange("amount", n)} />
    </RecordField>
    <RecordField label="How often">
      <select
        className={recordInputClass}
        value={rule.period ?? "monthly"}
        onChange={(e) => onChange("period", e.currentTarget.value as PayPeriod)}
      >
        {PERIOD_OPTIONS.filter((o) => o.value !== "semimonthly").map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </RecordField>
    <RecordField label="First due">
      <input
        className={recordInputClass}
        type="date"
        value={rule.firstDate ?? ""}
        onChange={(e) => onChange("firstDate", e.target.value)}
      />
    </RecordField>
    <RecordField label="Ends (optional)">
      <input
        className={recordInputClass}
        type="date"
        value={rule.endDate ?? ""}
        onChange={(e) => onChange("endDate", e.target.value)}
      />
    </RecordField>
  </RuleShell>
);
