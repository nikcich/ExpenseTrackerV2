import { useCallback, useMemo } from "react";
import type { Grant, RsuSettlement } from "@/types/types";
import { formatShortDate } from "@/utils/utils";
import { settlementNetShares } from "@/utils/rsu-forecast";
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
import { formatRsuMoney } from "./rsuPageUtils";

const emptySettlement = (): Partial<RsuSettlement> => ({
  grantId: "",
  date: "",
  shares: 0,
  basisPrice: 0,
  sharesWithheld: 0,
});

export function SettlementsSection({
  settlements,
  grants,
  grantMap,
  onAdd,
  onUpdate,
  onRemove,
}: {
  settlements: RsuSettlement[];
  grants: Grant[];
  grantMap: Map<string, Grant>;
  onAdd: (settlement: RsuSettlement) => void;
  onUpdate: (id: string, settlement: RsuSettlement) => void;
  onRemove: (id: string) => void;
}) {
  const editor = useRecordEditor<RsuSettlement>(emptySettlement);
  const { form, patch } = editor;
  const valid = !!form.grantId && !!form.date && !!form.shares && !!form.basisPrice;

  const sortedSettlements = useMemo(
    () => [...settlements].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [settlements],
  );

  const startNew = () => {
    editor.startNew();
    if (grants.length === 1) patch({ grantId: grants[0].id });
  };

  const save = useCallback(() => {
    if (!valid) return;
    const settlement: RsuSettlement = {
      id: editor.isNew ? "" : (editor.editingId ?? ""),
      grantId: form.grantId!,
      date: form.date!,
      shares: Number(form.shares),
      basisPrice: Number(form.basisPrice),
      sharesWithheld: Number(form.sharesWithheld ?? 0),
    };
    if (editor.isNew) onAdd(settlement);
    else onUpdate(settlement.id, settlement);
    editor.close();
  }, [valid, form, editor, onAdd, onUpdate]);

  const netPreview =
    form.shares && form.basisPrice
      ? `${(Number(form.shares) - Number(form.sharesWithheld ?? 0)).toLocaleString()} net shares worth ${formatRsuMoney(
          (Number(form.shares) - Number(form.sharesWithheld ?? 0)) * Number(form.basisPrice),
        )}`
      : undefined;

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
      <RecordField label="Delivered on">
        <input className={recordInputClass} type="date" value={form.date ?? ""} onChange={(e) => patch({ date: e.target.value })} />
      </RecordField>
      <RecordField label="Shares delivered">
        <NumberInput value={form.shares} onChange={(n) => patch({ shares: n })} />
      </RecordField>
      <RecordField label="Withheld for tax" hint="Shares your employer kept to cover taxes.">
        <NumberInput value={form.sharesWithheld} onChange={(n) => patch({ sharesWithheld: n })} />
      </RecordField>
      <RecordField label="Cost basis per share" hint={netPreview}>
        <NumberInput value={form.basisPrice} onChange={(n) => patch({ basisPrice: n })} />
      </RecordField>
    </RecordFields>
  );

  return (
    <RecordSection
      title="Settlements"
      description="When vested shares were actually delivered to you, with the tax withheld and the cost basis."
      addLabel="Add settlement"
      onAdd={grants.length > 0 ? startNew : undefined}
    >
      <RecordList empty={grants.length === 0 ? "Add a grant first." : "No settlements recorded yet."}>
        {editor.isNew && (
          <RecordRow title="New settlement" expanded onToggle={editor.close}>
            {fields}
            <RecordActions onCancel={editor.close} onSave={save} saveLabel="Add settlement" saveDisabled={!valid} />
          </RecordRow>
        )}
        {sortedSettlements.map((s) => {
          const net = settlementNetShares(s);
          const withheld = s.sharesWithheld ?? 0;
          return (
            <RecordRow
              key={s.id}
              title={formatShortDate(s.date)}
              summary={`${grantMap.get(s.grantId)?.name ?? "Unknown grant"} · ${
                withheld > 0
                  ? `${s.shares.toLocaleString()} delivered − ${withheld.toLocaleString()} withheld = ${net.toLocaleString()} net`
                  : `${net.toLocaleString()} shares`
              } at ${formatRsuMoney(s.basisPrice)}`}
              trailing={formatRsuMoney(net * s.basisPrice)}
              expanded={editor.editingId === s.id}
              onToggle={() => editor.toggle(s)}
            >
              {fields}
              <RecordActions
                onDelete={() => {
                  onRemove(s.id);
                  editor.close();
                }}
                onCancel={editor.close}
                onSave={save}
                saveDisabled={!valid}
              />
            </RecordRow>
          );
        })}
      </RecordList>
    </RecordSection>
  );
}
