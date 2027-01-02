import type { Period } from "../period";

/** Where each delivery falls in the chart: when it was delivered, and how many business days it took. */
const DAY = 86_400_000;
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
export type Frame = { width: number; height: number; left: number; right: number; top: number; bottom: number };
export type Scale = { x: (instant: number) => number; y: (days: number) => number; rows: number[]; columns: { at: number; label: string }[]; most: number };

const month = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const day = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
/** At most this many dates along the bottom for each 100 px of it. */
const DATES_PER_100 = 1.5;

/** A round top that leaves room above the longest one, and rows that never crowd. */
export function topOf(longest: number): { most: number; step: number } {
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find(one => longest / one <= 7) ?? 200;
  return { most: Math.max(step, Math.ceil(Math.max(1, longest) / step) * step), step };
}
export function scaleOf(period: Period, longest: number, frame: Frame): Scale {
  const from = noon(period.from) - DAY / 2, to = noon(period.to) + DAY / 2, { most, step } = topOf(longest);
  const inner = frame.width - frame.left - frame.right, tall = frame.height - frame.top - frame.bottom;
  const x = (instant: number) => frame.left + Math.min(1, Math.max(0, (instant - from) / (to - from))) * inner;
  const room = Math.max(2, Math.floor(inner / 100 * DATES_PER_100)), length = (to - from) / DAY;
  const columns: Scale["columns"] = [];
  if (length > 62) {
    // The middle of each month that has its middle in the period, leaving some out when they do not fit.
    const [year, first] = period.from.split("-").map(Number), middles: number[] = [];
    for (let index = 0; index < 13; index += 1) { const at = Date.UTC(year, first - 1 + index, 16); if (at > from && at < to) middles.push(at); }
    const skip = Math.ceil(middles.length / room);
    middles.forEach((at, index) => { if (index % skip === 0) columns.push({ at: x(at), label: month.format(at).replace(".", "") }); });
  } else {
    const gap = Math.max(1, Math.ceil(length / Math.min(room, 8)));
    for (let at = from + DAY / 2; at < to; at += gap * DAY) columns.push({ at: x(at), label: day.format(at).replace(".", "") });
  }
  return { x, y: days => frame.top + (1 - days / most) * tall, rows: Array.from({ length: most / step + 1 }, (_, index) => index * step), columns, most };
}

/** A smooth line through its points, flat at each one, so it never goes past what it says. */
export function smooth(points: readonly (readonly [number, number])[]): string {
  const round = (value: number) => Math.round(value * 10) / 10;
  return points.map(([x, y], index) => {
    if (index === 0) return `M${round(x)},${round(y)}`;
    const [lastX, lastY] = points[index - 1], middle = (lastX + x) / 2;
    return `C${round(middle)},${round(lastY)} ${round(middle)},${round(y)} ${round(x)},${round(y)}`;
  }).join("");
}
/** The dot under a finger: the nearest one that is near enough. */
export function nearest<P extends { x: number; y: number }>(points: readonly P[], x: number, y: number, reach = 26): P | null {
  let best: P | null = null, least = reach;
  for (const point of points) { const gap = Math.hypot(point.x - x, point.y - y); if (gap <= least) { least = gap; best = point; } }
  return best;
}
export const lineAt = (date: string) => noon(date);
