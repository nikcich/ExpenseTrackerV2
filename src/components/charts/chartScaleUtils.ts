const TICK_SLOT_PX = 46;
const MAX_TICKS = 14;

export function catBandTick(i: number, total: number, plotWidth?: number): boolean {
  const fits = plotWidth ? Math.max(3, Math.floor(plotWidth / TICK_SLOT_PX)) : MAX_TICKS;
  const maxTicks = Math.min(MAX_TICKS, fits);
  if (total <= maxTicks) return true;
  const step = Math.ceil(total / maxTicks);
  return i % step === 0;
}

export function valFormat(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  if (abs >= 100) return `${Math.round(v)}`;
  return `${Math.round(v * 10) / 10}`;
}

const CHAR_PX = 6.2;

export function tickRotation(labels: string[], slotPx: number): number {
  const longest = Math.max(0, ...labels.map((l) => l.length));
  return longest * CHAR_PX + 8 > slotPx ? -30 : 0;
}

export function barPath(x: number, y: number, w: number, h: number, r: number, end: "top" | "right"): string {
  const radius = Math.max(0, Math.min(r, end === "top" ? w / 2 : h / 2, end === "top" ? h : w));
  if (radius === 0) return `M ${x} ${y} h ${w} v ${h} h ${-w} Z`;
  if (end === "top") {
    return [
      `M ${x} ${y + h}`,
      `V ${y + radius}`,
      `Q ${x} ${y} ${x + radius} ${y}`,
      `H ${x + w - radius}`,
      `Q ${x + w} ${y} ${x + w} ${y + radius}`,
      `V ${y + h}`,
      "Z",
    ].join(" ");
  }
  return [
    `M ${x} ${y}`,
    `H ${x + w - radius}`,
    `Q ${x + w} ${y} ${x + w} ${y + radius}`,
    `V ${y + h - radius}`,
    `Q ${x + w} ${y + h} ${x + w - radius} ${y + h}`,
    `H ${x}`,
    "Z",
  ].join(" ");
}
