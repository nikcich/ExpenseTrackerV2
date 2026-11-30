import { useCallback } from "react";
import type { Grant, Stock } from "@/types/types";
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
import { grantsUsingStock, formatRsuMoney } from "./rsuPageUtils";

const emptyStock = (): Partial<Stock> => ({ ticker: "", currentPrice: 0 });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function StocksSection({
  stocks,
  grants,
  onAdd,
  onUpdate,
  onRemove,
}: {
  stocks: Stock[];
  grants: Grant[];
  onAdd: (stock: Stock) => void;
  onUpdate: (id: string, stock: Stock) => void;
  onRemove: (id: string) => void;
}) {
  const editor = useRecordEditor<Stock>(emptyStock);
  const { form, patch } = editor;
  const valid = !!form.ticker && !!form.currentPrice;

  const save = useCallback(() => {
    if (!valid) return;
    const stock: Stock = { id: editor.isNew ? "" : (editor.editingId ?? ""), ticker: form.ticker!, currentPrice: form.currentPrice! };
    if (editor.isNew) onAdd(stock);
    else onUpdate(stock.id, stock);
    editor.close();
  }, [valid, form, editor, onAdd, onUpdate]);

  const fields = (
    <RecordFields>
      <RecordField label="Ticker">
        <input
          className={recordInputClass}
          autoFocus={editor.isNew}
          value={form.ticker ?? ""}
          placeholder="e.g. AAPL"
          onChange={(e) => patch({ ticker: e.target.value.toUpperCase() })}
        />
      </RecordField>
      <RecordField label="Current price" hint="Used to value your shares everywhere in the app.">
        <NumberInput value={form.currentPrice} onChange={(n) => patch({ currentPrice: n })} />
      </RecordField>
    </RecordFields>
  );

  return (
    <RecordSection
      title="Stocks"
      description="The companies your grants are in, and their current share price."
      addLabel="Add stock"
      onAdd={editor.startNew}
    >
      <RecordList empty="Add the stock your grants are in to get started.">
        {editor.isNew && (
          <RecordRow title="New stock" expanded onToggle={editor.close}>
            {fields}
            <RecordActions onCancel={editor.close} onSave={save} saveLabel="Add stock" saveDisabled={!valid} />
          </RecordRow>
        )}
        {stocks.map((s) => {
          const dependents = grantsUsingStock(s.id, grants);
          const expanded = editor.editingId === s.id;
          return (
            <RecordRow
              key={s.id}
              title={s.ticker}
              summary={dependents.length > 0 ? `Used by ${plural(dependents.length, "grant", "grants")}` : "No grants yet"}
              trailing={formatRsuMoney(s.currentPrice)}
              expanded={expanded}
              onToggle={() => editor.toggle(s)}
            >
              {fields}
              <RecordActions
                onDelete={() => {
                  onRemove(s.id);
                  editor.close();
                }}
                deleteDisabledReason={
                  dependents.length > 0
                    ? `Used by ${plural(dependents.length, "grant", "grants")} — delete ${dependents.length === 1 ? "it" : "them"} first`
                    : undefined
                }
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
