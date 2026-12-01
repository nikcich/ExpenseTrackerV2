import { formatPercent } from "@/utils/utils";
import { Chip } from "./SummaryPanel";

/** The change from `previous` to `current` as a tinted chip; nothing when there is no comparison. */
export function Delta({ current, previous, goodUp }: { current: number; previous: number; goodUp: boolean }) {
  if (previous === 0) return null;
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.round(pct) === 0) return <Chip tone="flat">no change</Chip>;
  const isUp = current > previous;
  return (
    <Chip tone={isUp === goodUp ? "up" : "down"}>
      {isUp ? "↑" : "↓"} {formatPercent(Math.abs(pct))}
    </Chip>
  );
}
