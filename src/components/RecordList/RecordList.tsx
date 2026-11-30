import { useCallback, useEffect, useState, type ReactNode } from "react";
import { FiChevronRight, FiPlus } from "react-icons/fi";
import styles from "./RecordList.module.scss";

const CONFIRM_MS = 3000;

export const recordInputClass = styles.input;

const NUMBER_PATTERN = /^-?\d*\.?\d*$/;

export const NumberInput = ({
  value,
  onChange,
  placeholder = "0",
  integer,
  autoFocus,
}: {
  value: number | undefined;
  onChange: (value: number) => void;
  placeholder?: string;
  integer?: boolean;
  autoFocus?: boolean;
}) => {
  const [text, setText] = useState(value ? String(value) : "");

  useEffect(() => {
    setText((current) => (Number(current || 0) === (value ?? 0) ? current : value ? String(value) : ""));
  }, [value]);

  return (
    <input
      className={styles.input}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      autoFocus={autoFocus}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        const next = e.target.value.trim();
        if (!NUMBER_PATTERN.test(next) || (integer && next.includes("."))) return;
        setText(next);
        const n = Number(next);
        onChange(Number.isNaN(n) ? 0 : n);
      }}
    />
  );
};

export const RecordSection = ({
  title,
  description,
  addLabel,
  onAdd,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  addLabel?: string;
  onAdd?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section className={styles.section}>
    <div className={styles.sectionHeader}>
      <div className={styles.sectionHeading}>
        <span className={styles.sectionTitle}>{title}</span>
        {description && <span className={styles.sectionDescription}>{description}</span>}
      </div>
      {actions}
      {addLabel && onAdd && (
        <button className={styles.addBtn} onClick={onAdd}>
          <FiPlus /> {addLabel}
        </button>
      )}
    </div>
    {children}
  </section>
);

export const RecordList = ({ children, empty }: { children: ReactNode; empty?: ReactNode }) => {
  const hasChildren = Array.isArray(children) ? children.flat().some(Boolean) : Boolean(children);
  if (!hasChildren) return empty ? <span className={styles.empty}>{empty}</span> : null;
  return <div className={styles.list}>{children}</div>;
};

export const RecordRow = ({
  title,
  summary,
  trailing,
  expanded,
  onToggle,
  children,
}: {
  title: ReactNode;
  summary?: ReactNode;
  trailing?: ReactNode;
  expanded: boolean;
  onToggle?: () => void;
  children?: ReactNode;
}) => (
  <div className={`${styles.row} ${expanded ? styles.rowOpen : ""}`}>
    <button
      type="button"
      className={styles.rowHeader}
      onClick={onToggle}
      aria-expanded={onToggle ? expanded : undefined}
      disabled={!onToggle}
    >
      <span className={styles.rowTitle}>{title}</span>
      <span className={styles.rowSummary}>{summary}</span>
      {trailing !== undefined && <span className={styles.rowTrailing}>{trailing}</span>}
      {onToggle && <FiChevronRight className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`} />}
    </button>
    {expanded && children && <div className={styles.rowBody}>{children}</div>}
  </div>
);

export const RecordFields = ({ children }: { children: ReactNode }) => (
  <div className={styles.fields}>{children}</div>
);

export const RecordField = ({
  label,
  hint,
  wide,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  wide?: boolean;
  error?: boolean;
  children: ReactNode;
}) => (
  <label className={`${styles.field} ${wide ? styles.fieldWide : ""} ${error ? styles.fieldError : ""}`}>
    <span className={styles.fieldLabel}>{label}</span>
    {children}
    {hint && <span className={styles.fieldHint}>{hint}</span>}
  </label>
);

const DeleteButton = ({
  onConfirm,
  disabledReason,
  label = "Delete",
  confirmLabel = "Confirm delete?",
}: {
  onConfirm: () => void;
  disabledReason?: string;
  label?: string;
  confirmLabel?: string;
}) => {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);

  if (disabledReason) return <span className={styles.deleteBlocked}>{disabledReason}</span>;

  return (
    <button
      type="button"
      className={confirming ? styles.deleteConfirm : styles.deleteBtn}
      onClick={() => (confirming ? onConfirm() : setConfirming(true))}
    >
      {confirming ? confirmLabel : label}
    </button>
  );
};

export const RecordActions = ({
  onDelete,
  deleteDisabledReason,
  deleteLabel,
  deleteConfirmLabel,
  onCancel,
  onSave,
  saveLabel = "Save",
  saveDisabled,
}: {
  onDelete?: () => void;
  deleteDisabledReason?: string;
  deleteLabel?: string;
  deleteConfirmLabel?: string;
  onCancel?: () => void;
  onSave: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
}) => (
  <div className={styles.actions}>
    <div>{onDelete && <DeleteButton
          onConfirm={onDelete}
          disabledReason={deleteDisabledReason}
          label={deleteLabel}
          confirmLabel={deleteConfirmLabel}
        />}</div>
    <div className={styles.actionsRight}>
      {onCancel && (
        <button type="button" className={styles.cancelBtn} onClick={onCancel}>
          Cancel
        </button>
      )}
      <button type="button" className={styles.saveBtn} onClick={onSave} disabled={saveDisabled}>
        {saveLabel}
      </button>
    </div>
  </div>
);

export const NEW_RECORD = "__new__";

export function useRecordEditor<T extends { id: string }>(empty: () => Partial<T>) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<T>>(empty);

  const startNew = useCallback(() => {
    setForm(empty());
    setEditingId(NEW_RECORD);
  }, [empty]);

  const toggle = useCallback(
    (record: T) => {
      if (editingId === record.id) {
        setEditingId(null);
        return;
      }
      setForm({ ...record });
      setEditingId(record.id);
    },
    [editingId],
  );

  const close = useCallback(() => {
    setEditingId(null);
    setForm(empty());
  }, [empty]);

  const patch = useCallback((changes: Partial<T>) => setForm((prev) => ({ ...prev, ...changes })), []);

  return { editingId, isNew: editingId === NEW_RECORD, form, patch, startNew, toggle, close };
}
