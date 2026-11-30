import { useCallback, useMemo } from "react";
import type { Grant, RsuVest } from "@/types/types";
import { formatShortDate } from "@/utils/utils";
import {
  NumberInput,
  RecordActions,
  RecordField,
  RecordFields,
  RecordList,
  RecordRow,
  RecordSection,
  recordInputClass,
  useRecordEditor,
} from "@/components/RecordList/RecordList";

const emptyVest = (): Partial<RsuVest> => ({ grantId: "", vestDate: "", shares: 0 });

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function VestsSection({
  vests,
  grants,
  grantMap,
  onAdd,
  onUpdate,
  onRemove,
}: {
  vests: RsuVest[];
  grants: Grant[];
  grantMap: Map<string, Grant>;
  onAdd: (vest: RsuVest) => void;
  onUpdate: (id: string, vest: RsuVest) => void;
  onRemove: (id: string) => void;
}) {
  const editor = useRecordEditor<RsuVest>(emptyVest);
  const { form, patch } = editor;
  const valid = !!form.grantId && !!form.vestDate && !!form.shares;

  const sortedVests = useMemo(
    () => [...vests].sort((a, b) => new Date(b.vestDate).getTime() - new Date(a.vestDate).getTime()),
    [vests],
  );

  const startNew = () => {
    editor.startNew();
    if (grants.length === 1) patch({ grantId: grants[0].id });
  };

  const save = useCallback(() => {
    if (!valid) return;
    const vest: RsuVest = {
      id: editor.isNew ? "" : (editor.editingId ?? ""),
      grantId: form.grantId!,
      vestDate: form.vestDate!,
      shares: Number(form.shares),
    };
    if (editor.isNew) onAdd(vest);
    else onUpdate(vest.id, vest);
    editor.close();
  }, [valid, form, editor, onAdd, onUpdate]);

  const fields = (
    <RecordFields>
      <RecordField label="Grant">
        <select className={recordInputClass} value={form.grantId ?? ""} onChange={(e) => patch({ grantId: e.target.value })}>
          <option value="">Choose a grant…</option>
          {grants.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </RecordField>
      <RecordField label="Vest date">
        <input className={recordInputClass} type="date" value={form.vestDate ?? ""} onChange={(e) => patch({ vestDate: e.target.value })} />
      </RecordField>
      <RecordField label="Shares">
        <NumberInput value={form.shares} onChange={(n) => patch({ shares: n })} />
      </RecordField>
    </RecordFields>
  );

  return (
    <RecordSection
      title="Vests"
      description="When shares became yours under a grant's schedule. No money changes hands yet — record the delivery under Settlements."
      addLabel="Add vest"
      onAdd={grants.length > 0 ? startNew : undefined}
    >
      <RecordList empty={grants.length === 0 ? "Add a grant first." : "No vests recorded yet."}>
        {editor.isNew && (
          <RecordRow title="New vest" expanded onToggle={editor.close}>
            {fields}
            <RecordActions onCancel={editor.close} onSave={save} saveLabel="Add vest" saveDisabled={!valid} />
          </RecordRow>
        )}
        {sortedVests.map((v) => (
          <RecordRow
            key={v.id}
            title={formatShortDate(v.vestDate)}
            summary={grantMap.get(v.grantId)?.name ?? "Unknown grant"}
            trailing={plural(v.shares, "share", "shares")}
            expanded={editor.editingId === v.id}
            onToggle={() => editor.toggle(v)}
          >
            {fields}
            <RecordActions
              onDelete={() => {
                onRemove(v.id);
                editor.close();
              }}
              onCancel={editor.close}
              onSave={save}
              saveDisabled={!valid}
            />
          </RecordRow>
        ))}
      </RecordList>
    </RecordSection>
  );
}
