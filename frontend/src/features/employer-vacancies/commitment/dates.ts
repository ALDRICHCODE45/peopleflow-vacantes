/** Civil dates (`2027-01-08`) as moments of a line: a day has no hour nor zone. */
export type Moment = { date: string; labels: string[]; at: number; atNarrow: number };
export type Line = { moments: Moment[]; today: number; todayNarrow: number };

const DAY = 86_400_000;
const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;
const iso = (value: number) => new Date(value * DAY).toISOString().slice(0, 10);

/** Business days from today to a date to come: as the board counts them, without today. */
export function businessDaysTo(today: string, date: string, nonBusiness: readonly string[]): number {
  const free = new Set(nonBusiness);
  let count = 0;
  for (let at = day(today) + 1; at <= day(date); at++) if (!free.has(iso(at))) count++;
  return count;
}

/** Each one in its real place, only pushed apart as much as its label needs (`gap`, in hundredths of the line). */
function spread(places: readonly number[], gap: number): number[] {
  const out = [...places];
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap);
  if (out.length > 0) out[out.length - 1] = Math.min(100, out[out.length - 1]);
  for (let i = out.length - 2; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - gap);
  return out;
}

/** Today goes between its neighbours in the same proportion as the days, wherever their labels pushed them. */
function between(now: number, days: readonly number[], places: readonly number[], real: number): number {
  const next = days.findIndex(value => value >= now);
  if (next < 0) return Math.max(real, places[places.length - 1]);
  if (days[next] === now) return places[next];
  if (next === 0) return Math.min(real, places[0]);
  return places[next - 1] + (places[next] - places[next - 1]) * (now - days[next - 1]) / (days[next] - days[next - 1]);
}

/** The dates that are known, in order. Two on the same day are one moment with two names. */
export function lineOf(today: string, known: readonly { label: string; date: string | null }[]): Line | null {
  const byDate = new Map<string, string[]>();
  for (const { label, date } of known) if (date) byDate.set(date, [...byDate.get(date) ?? [], label]);
  if (byDate.size === 0) return null;
  const dates = [...byDate.keys()].sort(), days = dates.map(day), now = day(today), from = Math.min(now, days[0]), span = Math.max(now, days[days.length - 1]) - from;
  const real = (value: number) => span === 0 ? 0 : (value - from) / span * 100, wide = spread(days.map(real), 14), narrow = spread(days.map(real), 34);
  return { moments: dates.map((date, i) => ({ date, labels: byDate.get(date)!, at: wide[i], atNarrow: narrow[i] })), today: between(now, days, wide, real(now)), todayNarrow: between(now, days, narrow, real(now)) };
}
