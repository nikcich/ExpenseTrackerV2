import { memo, useMemo } from "react";
import { Sparkline } from "@/components/Sparkline/Sparkline";
import { formatCurrency, formatMonthShort } from "@/utils/utils";

export const NetSparkline = memo(function NetSparkline({
  data,
  months,
  selectedIndex,
  formatLabel,
  onSelect,
}: {
  data: number[];
  months: Date[];
  selectedIndex: number;
  formatLabel?: (date: Date) => string;
  onSelect?: (index: number) => void;
}) {
  const fmt = formatLabel ?? formatMonthShort;

  const points = useMemo(
    () => data.map((v, i) => ({ label: fmt(months[i]), value: v })),
    [data, months, fmt],
  );

  const { yMin, yMax } = useMemo(() => {
    const lo = Math.min(0, ...data);
    const hi = Math.max(0, ...data);
    const headroom = (hi - lo || 1) * 0.12;
    return { yMin: lo - headroom, yMax: hi + headroom };
  }, [data]);

  return (
    <Sparkline
      data={points}
      segmentColors={{
        positive: "var(--fg-success)",
        negative: "var(--fg-error)",
      }}
      height={60}
      padding={{ top: 2, right: 15, bottom: 14, left: 15 }}
      yMin={yMin}
      yMax={yMax}
      showArea
      showDots
      selectedIndex={selectedIndex}
      showLabels="auto"
      emptyText="No data"
      onSelect={onSelect}
      formatValue={formatCurrency}
    />
  );
});
