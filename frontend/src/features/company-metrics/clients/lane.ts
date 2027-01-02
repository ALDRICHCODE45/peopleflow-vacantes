import type { AskedVacancy } from "./model";

/** The lane of a client: each vacancy is a line from its publication to its close, and they pile up only while they live at the same time. */
const DAY = 86_400_000;
export type Line = { vacancy: AskedVacancy; x: number; y: number; width: number; height: number };
/** From here on the rows get thinner, so a client with many at once does not take the whole page. */
const ROOMY = 8, PITCH = 9;

export function laneOf(vacancies: readonly AskedVacancy[], x: (instant: number) => number, asOf: number): { lines: Line[]; height: number } {
  const ends: number[] = [], rows = vacancies.map(one => {
    const from = Date.parse(one.published_at), free = ends.findIndex(end => end < from - 2 * DAY), row = free < 0 ? ends.length : free;
    ends[row] = one.ended_at ? Date.parse(one.ended_at) : one.state === "open" ? asOf : from;
    return { from, to: ends[row], row };
  });
  const pitch = ends.length <= ROOMY ? PITCH : Math.max(4, ROOMY * PITCH / ends.length), height = Math.min(6, pitch - 1.5);
  return {
    height: Math.max(1, ends.length) * pitch + 5,
    lines: rows.map(({ from, to, row }, index) => ({ vacancy: vacancies[index], x: x(from), y: row * pitch + 4, width: Math.max(6, x(to) - x(from)), height })),
  };
}
