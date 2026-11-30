import { useCallback, useMemo } from "react";
import type { Sale, Stock } from "@/types/types";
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
import { formatRsuMoney } from "./rsuPageUtils";
import styles from "./RSU.module.scss";

const emptySale = (): Partial<Sale> => ({ stockId: "", date: "", shares: 0, salePrice: 0, basisPrice: 0 });

const signedMoney = (n: number) => `${n >= 0 ? "+" : "−"}${formatRsuMoney(Math.abs(n))}`;

export function SalesSection({
  sales,
  stocks,
  stockMap,
  onAdd,
  onUpdate,
  onRemove,
}: {
  sales: Sale[];
  stocks: Stock[];
  stockMap: Map<string, Stock>;
  onAdd: (sale: Sale) => void;
  onUpdate: (id: string, sale: Sale) => void;
  onRemove: (id: string) => void;
}) {
  const editor = useRecordEditor<Sale>(emptySale);
  const { form, patch } = editor;
  const valid = !!form.stockId && !!form.date && !!form.shares && !!form.salePrice && !!form.basisPrice;

  const sortedSales = useMemo(
    () => [...sales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [sales],
  );

  const startNew = () => {
    editor.startNew();
    if (stocks.length === 1) patch({ stockId: stocks[0].id });
  };

  const save = useCallback(() => {
    if (!valid) return;
    const sale: Sale = {
      id: editor.isNew ? "" : (editor.editingId ?? ""),
      stockId: form.stockId!,
      date: form.date!,
      shares: Number(form.shares),
      salePrice: Number(form.salePrice),
      basisPrice: Number(form.basisPrice),
    };
    if (editor.isNew) onAdd(sale);
    else onUpdate(sale.id, sale);
    editor.close();
  }, [valid, form, editor, onAdd, onUpdate]);

  const gainPreview =
    form.shares && form.salePrice && form.basisPrice
      ? `${signedMoney((Number(form.salePrice) - Number(form.basisPrice)) * Number(form.shares))} gain`
      : undefined;

  const fields = (
    <RecordFields>
      <RecordField label="Stock">
        <select className={recordInputClass} value={form.stockId ?? ""} onChange={(e) => patch({ stockId: e.target.value })}>
          <option value="">Choose a stock…</option>
          {stocks.map((s) => (
            <option key={s.id} value={s.id}>
              {s.ticker}
            </option>
          ))}
        </select>
      </RecordField>
      <RecordField label="Sold on">
        <input className={recordInputClass} type="date" value={form.date ?? ""} onChange={(e) => patch({ date: e.target.value })} />
      </RecordField>
      <RecordField label="Shares sold">
        <NumberInput value={form.shares} onChange={(n) => patch({ shares: n })} />
      </RecordField>
      <RecordField label="Sale price per share">
        <NumberInput value={form.salePrice} onChange={(n) => patch({ salePrice: n })} />
      </RecordField>
      <RecordField label="Cost basis per share" hint={gainPreview}>
        <NumberInput value={form.basisPrice} onChange={(n) => patch({ basisPrice: n })} />
      </RecordField>
    </RecordFields>
  );

  return (
    <RecordSection
      title="Sales"
      description="Shares you sold, so gains are counted and your holdings stay accurate."
      addLabel="Add sale"
      onAdd={stocks.length > 0 ? startNew : undefined}
    >
      <RecordList empty={stocks.length === 0 ? "Add a stock first." : "No sales recorded yet."}>
        {editor.isNew && (
          <RecordRow title="New sale" expanded onToggle={editor.close}>
            {fields}
            <RecordActions onCancel={editor.close} onSave={save} saveLabel="Add sale" saveDisabled={!valid} />
          </RecordRow>
        )}
        {sortedSales.map((s) => {
          const gain = (s.salePrice - s.basisPrice) * s.shares;
          return (
            <RecordRow
              key={s.id}
              title={formatShortDate(s.date)}
              summary={`${stockMap.get(s.stockId)?.ticker ?? "—"} · ${s.shares.toLocaleString()} shares at ${formatRsuMoney(
                s.salePrice,
              )} (basis ${formatRsuMoney(s.basisPrice)})`}
              trailing={<span className={gain >= 0 ? styles.money : styles.debtColor}>{signedMoney(gain)}</span>}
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
