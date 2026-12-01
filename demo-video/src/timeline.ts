import data from "./timeline.json";

export type MoveEvent = { t: number; type: "move"; x: number; y: number };
export type ClickEvent = { t: number; type: "click"; x: number; y: number };
export type ChapterEvent = { t: number; type: "chapter"; title: string; subtitle: string };
export type FocusEvent = { t: number; type: "focus"; x: number; y: number; zoom: number };
export type TimelineEvent = MoveEvent | ClickEvent | ChapterEvent | FocusEvent | { t: number; type: "end" };

export type Timeline = {
  viewport: { width: number; height: number };
  duration: number;
  events: TimelineEvent[];
};

export const timeline = data as Timeline;

export const moves = timeline.events.filter((e): e is MoveEvent => e.type === "move");
export const clicks = timeline.events.filter((e): e is ClickEvent => e.type === "click");
export const chapters = timeline.events.filter((e): e is ChapterEvent => e.type === "chapter");
export const focuses = timeline.events.filter((e): e is FocusEvent => e.type === "focus");

export const cursorAt = (t: number): { x: number; y: number } => {
  if (t <= moves[0].t) return moves[0];
  const last = moves[moves.length - 1];
  if (t >= last.t) return last;
  let lo = 0;
  let hi = moves.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (moves[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = moves[lo];
  const b = moves[hi];
  const p = (t - a.t) / (b.t - a.t || 1);
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
};
