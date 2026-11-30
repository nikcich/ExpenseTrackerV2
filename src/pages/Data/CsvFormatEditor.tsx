import { Spinner, Switch } from "@chakra-ui/react";
import { FiFileText } from "react-icons/fi";
import type { DynamicCsvDefinition, PreviewResult } from "@/types/types";
import {
  RecordActions,
  RecordField,
  RecordFields,
  recordInputClass,
} from "@/components/RecordList/RecordList";
import styles from "./Data.module.scss";

export type FormatDraft = Omit<DynamicCsvDefinition, "id">;

const DATE_FORMATS: { value: string; example: string }[] = [
  { value: "%m/%d/%Y", example: "03/14/2026" },
  { value: "%m/%d/%y", example: "03/14/26" },
  { value: "%d/%m/%Y", example: "14/03/2026" },
  { value: "%Y-%m-%d", example: "2026-03-14" },
  { value: "%d.%m.%Y", example: "14.03.2026" },
  { value: "%b %d, %Y", example: "Mar 14, 2026" },
];

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

const ColumnPicker = ({
  value,
  columns,
  optional,
  onChange,
}: {
  value: number | undefined;
  columns: { index: number; label: string }[];
  optional?: boolean;
  onChange: (index: number | undefined) => void;
}) => {
  if (columns.length === 0) {
    return (
      <input
        className={recordInputClass}
        inputMode="numeric"
        placeholder={optional ? "None" : "1"}
        value={value === undefined ? "" : value + 1}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          onChange(Number.isNaN(n) || n < 1 ? undefined : n - 1);
        }}
      />
    );
  }
  return (
    <select
      className={recordInputClass}
      value={value === undefined ? "" : String(value)}
      onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
    >
      {optional && <option value="">None</option>}
      {columns.map((c) => (
        <option key={c.index} value={c.index}>
          {c.label}
        </option>
      ))}
    </select>
  );
};

export function CsvFormatEditor({
  draft,
  onChange,
  isNew,
  sampleData,
  samplePath,
  sampleLoading,
  onPickSample,
  testResults,
  testLoading,
  testStale,
  onTest,
  onSave,
  onCancel,
  onDelete,
}: {
  draft: FormatDraft;
  onChange: (draft: FormatDraft) => void;
  isNew: boolean;
  sampleData: string[][];
  samplePath: string | null;
  sampleLoading: boolean;
  onPickSample: () => void;
  testResults: PreviewResult[];
  testLoading: boolean;
  testStale: boolean;
  onTest: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const columnCount = sampleData.reduce((max, row) => Math.max(max, row.length), 0);
  const headerRow = draft.hasHeaders ? sampleData[0] : undefined;
  const exampleRow = sampleData[draft.hasHeaders ? 1 : 0];
  const columns = Array.from({ length: columnCount }, (_, index) => ({
    index,
    label: [`Column ${index + 1}`, headerRow?.[index], exampleRow?.[index]]
      .filter((part) => part && part.trim())
      .map((part) => (part!.length > 28 ? `${part!.slice(0, 28)}…` : part))
      .join(" · "),
  }));
  const okCount = testResults.filter((r) => r.expense).length;
  const presetFormat = DATE_FORMATS.some((f) => f.value === draft.dateColumn.format);

  return (
    <>
      <div className={styles.sampleBar}>
        <FiFileText />
        {samplePath ? (
          <span className={styles.sampleName}>
            Sample: <strong>{fileName(samplePath)}</strong> · {Math.max(0, sampleData.length - (draft.hasHeaders ? 1 : 0))} rows shown
          </span>
        ) : (
          <span className={styles.sampleName}>Load a sample file from your bank to pick columns by their contents.</span>
        )}
        <button className={styles.linkBtn} onClick={onPickSample} disabled={sampleLoading}>
          {sampleLoading ? <Spinner size="xs" /> : samplePath ? "Choose another…" : "Choose a sample CSV…"}
        </button>
      </div>

      {sampleData.length > 0 && (
        <div className={styles.tableScroll}>
          <table className={styles.previewTable}>
            <thead>
              <tr>
                {Array.from({ length: columnCount }, (_, i) => (
                  <th key={i}>Column {i + 1}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sampleData.slice(0, 6).map((row, r) => (
                <tr key={r} className={draft.hasHeaders && r === 0 ? styles.headerRow : undefined}>
                  {Array.from({ length: columnCount }, (_, c) => (
                    <td key={c}>{row[c] ?? ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RecordFields>
        <RecordField label="Name" wide>
          <input
            className={recordInputClass}
            autoFocus={isNew}
            value={draft.name}
            placeholder="e.g. Chase checking"
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
        </RecordField>
        <RecordField label="Date column">
          <ColumnPicker
            value={draft.dateColumn.index}
            columns={columns}
            onChange={(i) => onChange({ ...draft, dateColumn: { ...draft.dateColumn, index: i ?? 0 } })}
          />
        </RecordField>
        <RecordField label="Date format" hint={presetFormat ? undefined : "Uses strftime codes, e.g. %m/%d/%Y"}>
          <select
            className={recordInputClass}
            value={presetFormat ? draft.dateColumn.format : "custom"}
            onChange={(e) =>
              onChange({
                ...draft,
                dateColumn: { ...draft.dateColumn, format: e.target.value === "custom" ? "" : e.target.value },
              })
            }
          >
            {DATE_FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.example}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </RecordField>
        {!presetFormat && (
          <RecordField label="Custom date format">
            <input
              className={recordInputClass}
              value={draft.dateColumn.format}
              placeholder="%m/%d/%Y"
              onChange={(e) => onChange({ ...draft, dateColumn: { ...draft.dateColumn, format: e.target.value } })}
            />
          </RecordField>
        )}
        <RecordField label="Description column">
          <ColumnPicker
            value={draft.descriptionColumn.index}
            columns={columns}
            onChange={(i) => onChange({ ...draft, descriptionColumn: { index: i ?? 0 } })}
          />
        </RecordField>
        <RecordField label="Amount column">
          <ColumnPicker
            value={draft.amountColumn.index}
            columns={columns}
            onChange={(i) => onChange({ ...draft, amountColumn: { ...draft.amountColumn, index: i ?? 0 } })}
          />
        </RecordField>
        <RecordField label="Tag column (optional)">
          <ColumnPicker
            optional
            value={draft.tagColumn?.index}
            columns={columns}
            onChange={(i) => onChange({ ...draft, tagColumn: i === undefined ? undefined : { index: i } })}
          />
        </RecordField>
        <RecordField label="Group column (optional)" hint="e.g. a trip or project name. Empty cells are fine.">
          <ColumnPicker
            optional
            value={draft.groupColumn?.index}
            columns={columns}
            onChange={(i) => onChange({ ...draft, groupColumn: i === undefined ? undefined : { index: i } })}
          />
        </RecordField>
        <RecordField label="Credit/debit column (optional)" hint="For files that mark each row as credit or debit.">
          <ColumnPicker
            optional
            value={draft.creditDebitColumn?.index}
            columns={columns}
            onChange={(i) =>
              onChange({
                ...draft,
                creditDebitColumn:
                  i === undefined ? undefined : { index: i, creditQuery: draft.creditDebitColumn?.creditQuery ?? "Credit" },
              })
            }
          />
        </RecordField>
        {draft.creditDebitColumn && (
          <RecordField label="Text that means credit" hint="Rows with this exact text are treated as money in.">
            <input
              className={recordInputClass}
              value={draft.creditDebitColumn.creditQuery}
              placeholder="Credit"
              onChange={(e) =>
                onChange({
                  ...draft,
                  creditDebitColumn: draft.creditDebitColumn
                    ? { ...draft.creditDebitColumn, creditQuery: e.target.value }
                    : undefined,
                })
              }
            />
          </RecordField>
        )}
      </RecordFields>

      <div className={styles.switches}>
        <label className={styles.switchRow}>
          <span className={styles.switchText}>
            <span>First row is a header</span>
            <span className={styles.switchHint}>Skip the first row because it holds column names.</span>
          </span>
          <Switch.Root
            colorPalette="blue"
            checked={draft.hasHeaders}
            onCheckedChange={(e) => onChange({ ...draft, hasHeaders: e.checked })}
          >
            <Switch.HiddenInput />
            <Switch.Control />
          </Switch.Root>
        </label>
        <label className={styles.switchRow}>
          <span className={styles.switchText}>
            <span>Flip the sign of amounts</span>
            <span className={styles.switchHint}>
              Turn on if your bank shows spending as negative numbers, so purchases come in as positive.
            </span>
          </span>
          <Switch.Root
            colorPalette="blue"
            checked={draft.amountColumn.inverted}
            onCheckedChange={(e) => onChange({ ...draft, amountColumn: { ...draft.amountColumn, inverted: e.checked } })}
          >
            <Switch.HiddenInput />
            <Switch.Control />
          </Switch.Root>
        </label>
      </div>

      {samplePath && (
        <div className={styles.testBar}>
          <button className={styles.secondaryBtn} onClick={onTest} disabled={testLoading}>
            {testLoading ? "Testing…" : testResults.length > 0 ? "Test again" : "Test with sample file"}
          </button>
          {testResults.length > 0 && (
            <span className={okCount === testResults.length ? styles.testOk : styles.testWarn}>
              {okCount} of {testResults.length} rows read
              {testStale ? " · you've changed something since this test" : ""}
            </span>
          )}
        </div>
      )}

      {testResults.length > 0 && (
        <div className={styles.tableScroll}>
          <table className={styles.previewTable}>
            <thead>
              <tr>
                <th>Row</th>
                <th>Date</th>
                <th>Description</th>
                <th>Amount</th>
                <th>Tags</th>
                <th>Group</th>
              </tr>
            </thead>
            <tbody>
              {testResults.map((r) => (
                <tr key={r.row} className={r.error ? styles.errorRow : undefined}>
                  <td className={styles.muted}>{r.row}</td>
                  {r.expense ? (
                    <>
                      <td>{r.expense.date.slice(0, 10)}</td>
                      <td>{r.expense.description}</td>
                      <td>${r.expense.amount.toFixed(2)}</td>
                      <td>{r.expense.tags.join(", ")}</td>
                      <td>{r.expense.group ?? ""}</td>
                    </>
                  ) : (
                    <td colSpan={5} className={styles.errorText}>
                      {r.error}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RecordActions
        onDelete={onDelete}
        deleteLabel="Delete format"
        onCancel={onCancel}
        onSave={onSave}
        saveLabel={isNew ? "Save format" : "Save changes"}
        saveDisabled={!draft.name.trim()}
      />
    </>
  );
}
