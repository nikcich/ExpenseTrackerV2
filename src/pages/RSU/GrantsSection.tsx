import { useCallback, useState } from "react";
import { format, parseISO, isValid } from "date-fns";
import type { Grant, Stock, RsuVest, RsuSettlement, VestingFrequency } from "@/types/types";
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
import { vestsUsingGrant, settlementsUsingGrant, formatRsuMoney } from "./rsuPageUtils";
import styles from "./RSU.module.scss";

type Preset = "equal" | "front" | "back" | "custom";

const DISTRIBUTION_PRESETS: Record<Exclude<Preset, "custom">, (years: number) => number[]> = {
  equal: (years) => Array(years).fill(100 / years),
  front: (years) => {
    const weights = [50, 30, 15, 5];
    if (years <= weights.length) return weights.slice(0, years);
    return [...weights, ...Array(years - weights.length).fill(0)];
  },
  back: (years) => {
    const weights = [5, 15, 30, 50];
    if (years <= weights.length) return weights.slice(0, years);
    return [...Array(years - weights.length).fill(0), ...weights];
  },
};

const FREQUENCY_LABELS: Record<VestingFrequency, string> = {
  monthly: "monthly",
  quarterly: "quarterly",
  "semi-annual": "twice a year",
  annual: "yearly",
};

type ScheduleForm = {
  startDate: string;
  totalYears: number;
  frequency: VestingFrequency;
  distribution: number[];
};

const defaultSchedule = (): ScheduleForm => ({
  startDate: "",
  totalYears: 4,
  frequency: "quarterly",
  distribution: [25, 25, 25, 25],
});

const emptyGrant = (): Partial<Grant> => ({ name: "", stockId: "", grantPrice: 0, totalShares: 0 });

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const roundPct = (n: number) => Math.round(n * 100) / 100;

const describeSchedule = (g: Grant): string | null => {
  const s = g.vestingSchedule;
  if (!s) return null;
  const start = parseISO(s.startDate);
  return `vests ${FREQUENCY_LABELS[s.frequency]} over ${plural(s.totalYears, "year", "years")}${
    isValid(start) ? ` from ${format(start, "MMM d, yyyy")}` : ""
  }`;
};

export function GrantsSection({
  grants,
  stocks,
  stockMap,
  vests,
  settlements,
  onAdd,
  onUpdate,
  onRemove,
}: {
  grants: Grant[];
  stocks: Stock[];
  stockMap: Map<string, Stock>;
  vests: RsuVest[];
  settlements: RsuSettlement[];
  onAdd: (grant: Grant) => void;
  onUpdate: (id: string, grant: Grant) => void;
  onRemove: (id: string) => void;
}) {
  const editor = useRecordEditor<Grant>(emptyGrant);
  const { form, patch } = editor;
  const [preset, setPreset] = useState<Preset>("equal");
  const [schedule, setSchedule] = useState<ScheduleForm>(defaultSchedule());
  const [showErrors, setShowErrors] = useState(false);

  const distributionSum = roundPct(schedule.distribution.reduce((a, b) => a + b, 0));
  const startMissing = !schedule.startDate;
  const distributionInvalid = distributionSum !== 100;
  const basicsMissing = !form.name || !form.stockId || !form.totalShares;
  const valid = !basicsMissing && !startMissing && !distributionInvalid;

  const startNew = () => {
    editor.startNew();
    setPreset("equal");
    setSchedule(defaultSchedule());
    setShowErrors(false);
  };

  const toggle = (grant: Grant) => {
    const opening = editor.editingId !== grant.id;
    editor.toggle(grant);
    if (!opening) return;
    setShowErrors(false);
    if (grant.vestingSchedule) {
      setPreset("custom");
      setSchedule({ ...grant.vestingSchedule, distribution: [...grant.vestingSchedule.distribution] });
    } else {
      setPreset("equal");
      setSchedule(defaultSchedule());
    }
  };

  const save = useCallback(() => {
    if (!valid) {
      setShowErrors(true);
      return;
    }
    const grant: Grant = {
      id: editor.isNew ? "" : (editor.editingId ?? ""),
      name: form.name!,
      stockId: form.stockId!,
      grantPrice: Number(form.grantPrice ?? 0),
      totalShares: Number(form.totalShares),
      vestingSchedule: { ...schedule },
    };
    if (editor.isNew) onAdd(grant);
    else onUpdate(grant.id, grant);
    editor.close();
  }, [valid, form, schedule, editor, onAdd, onUpdate]);

  const setYears = (years: number) => {
    const clamped = Math.max(1, Math.min(10, Math.round(years) || 1));
    const fn = preset === "custom" ? DISTRIBUTION_PRESETS.equal : DISTRIBUTION_PRESETS[preset];
    setSchedule((s) => ({ ...s, totalYears: clamped, distribution: fn(clamped) }));
  };

  const fields = (
    <>
      <RecordFields>
        <RecordField label="Name" wide>
          <input
            className={recordInputClass}
            autoFocus={editor.isNew}
            value={form.name ?? ""}
            placeholder="e.g. 2024 new-hire grant"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </RecordField>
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
        <RecordField label="Total shares">
          <NumberInput integer value={form.totalShares} onChange={(n) => patch({ totalShares: n })} />
        </RecordField>
        <RecordField label="Price at grant" hint="Used to show how much the stock has gained since.">
          <NumberInput value={form.grantPrice} onChange={(n) => patch({ grantPrice: n })} />
        </RecordField>
      </RecordFields>

      <span className={styles.subheading}>Vesting schedule</span>
      <RecordFields>
        <RecordField
          label="Vesting starts"
          error={showErrors && startMissing}
          hint={showErrors && startMissing ? "Pick the date vesting starts." : undefined}
        >
          <input
            className={recordInputClass}
            type="date"
            value={schedule.startDate}
            onChange={(e) => setSchedule((s) => ({ ...s, startDate: e.target.value }))}
          />
        </RecordField>
        <RecordField label="Over (years)">
          <NumberInput integer value={schedule.totalYears} onChange={setYears} placeholder="4" />
        </RecordField>
        <RecordField label="How often">
          <select
            className={recordInputClass}
            value={schedule.frequency}
            onChange={(e) => setSchedule((s) => ({ ...s, frequency: e.target.value as VestingFrequency }))}
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="semi-annual">Twice a year</option>
            <option value="annual">Yearly</option>
          </select>
        </RecordField>
        <RecordField label="Split across years">
          <select
            className={recordInputClass}
            value={preset}
            onChange={(e) => {
              const next = e.target.value as Preset;
              setPreset(next);
              if (next !== "custom") {
                setSchedule((s) => ({ ...s, distribution: DISTRIBUTION_PRESETS[next](s.totalYears) }));
              }
            }}
          >
            <option value="equal">Evenly</option>
            <option value="front">More early (front-loaded)</option>
            <option value="back">More later (back-loaded)</option>
            <option value="custom">Custom</option>
          </select>
        </RecordField>
      </RecordFields>

      {preset === "custom" ? (
        <div className={styles.distribution}>
          {schedule.distribution.map((pct, idx) => (
            <RecordField key={idx} label={`Year ${idx + 1} %`}>
              <NumberInput
                value={pct}
                onChange={(n) =>
                  setSchedule((s) => ({ ...s, distribution: s.distribution.map((v, i) => (i === idx ? n : v)) }))
                }
              />
            </RecordField>
          ))}
          <span className={distributionInvalid ? styles.distInvalid : styles.distValid}>
            {distributionSum}% of 100%
          </span>
        </div>
      ) : (
        <div className={styles.distributionPreview}>
          {schedule.distribution.map((pct, idx) => (
            <span key={idx} className={styles.distChip}>
              Year {idx + 1}: {roundPct(pct)}%
            </span>
          ))}
        </div>
      )}
    </>
  );

  return (
    <RecordSection
      title="Grants"
      description="Each award of shares and the schedule they vest on."
      addLabel="Add grant"
      onAdd={stocks.length > 0 ? startNew : undefined}
    >
      <RecordList empty={stocks.length === 0 ? "Add a stock first, then add the grants you received in it." : "No grants yet."}>
        {editor.isNew && (
          <RecordRow title="New grant" expanded onToggle={editor.close}>
            {fields}
            <RecordActions onCancel={editor.close} onSave={save} saveLabel="Add grant" saveDisabled={basicsMissing} />
          </RecordRow>
        )}
        {grants.map((g) => {
          const dependentVests = vestsUsingGrant(g.id, vests);
          const dependentSettlements = settlementsUsingGrant(g.id, settlements);
          const vested = dependentVests.reduce((sum, v) => sum + v.shares, 0);
          const blockers = [
            dependentVests.length > 0 ? plural(dependentVests.length, "vest", "vests") : null,
            dependentSettlements.length > 0 ? plural(dependentSettlements.length, "settlement", "settlements") : null,
          ].filter(Boolean);
          const ticker = stockMap.get(g.stockId)?.ticker ?? "—";
          return (
            <RecordRow
              key={g.id}
              title={g.name}
              summary={[`${ticker} · ${plural(g.totalShares, "share", "shares")}`, describeSchedule(g), g.grantPrice ? `granted at ${formatRsuMoney(g.grantPrice)}` : null]
                .filter(Boolean)
                .join(", ")}
              trailing={`${vested.toLocaleString()} of ${g.totalShares.toLocaleString()} vested`}
              expanded={editor.editingId === g.id}
              onToggle={() => toggle(g)}
            >
              {fields}
              <RecordActions
                onDelete={() => {
                  onRemove(g.id);
                  editor.close();
                }}
                deleteDisabledReason={blockers.length > 0 ? `Has ${blockers.join(" and ")} — delete those first` : undefined}
                onCancel={editor.close}
                onSave={save}
                saveDisabled={basicsMissing}
              />
            </RecordRow>
          );
        })}
      </RecordList>
    </RecordSection>
  );
}
