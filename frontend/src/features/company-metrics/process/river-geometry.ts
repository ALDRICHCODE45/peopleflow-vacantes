/** `at`: where the column is along the river. `people`: how many arrived at it. */
export type Bank = { at: number; people: number };
/** `places`: where each column is between the two ends, from 0 to 1, for the colours. */
export type RiverShape = { path: string; from: number; to: number; places: number[] };
type Course = {
  /** The line the river follows. */
  middle: number;
  /** What the column with most people measures. */
  widest: number;
  before: number; after: number;
  /** On a phone it falls. */
  down?: boolean;
};

/** However few arrive, the river is still seen. */
const THINNEST = 5;
const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The shape of the river: as wide as the people who arrived at each column, drawn through the real places of the columns. A column can
 * have more people than the first one (somebody can be added straight to it), so the widest is the largest of all.
 */
export function riverShape(banks: readonly Bank[], { middle, widest, before, after, down = false }: Course): RiverShape | null {
  if (!banks.length) return null;
  const most = Math.max(1, ...banks.map(({ people }) => people));
  const from = banks[0].at - before, to = banks.at(-1)!.at + after;
  const point = (along: number, across: number) => down ? `${round(across)},${round(along)}` : `${round(along)},${round(across)}`;
  const side = (sign: 1 | -1) => banks.map(({ at, people }) => [at, middle + sign * Math.max(people / most * widest, THINNEST) / 2] as const);
  const curve = (points: readonly (readonly [number, number])[]) => points.slice(1).map(([along, across], index) => {
    const [lastAlong, lastAcross] = points[index], bend = (lastAlong + along) / 2;
    return `C${point(bend, lastAcross)} ${point(bend, across)} ${point(along, across)}`;
  }).join("");
  const near = side(-1), far = side(1).reverse();
  return {
    path: `M${point(from, near[0][1])}L${point(...near[0])}${curve(near)}L${point(to, near.at(-1)![1])}L${point(to, far[0][1])}L${point(...far[0])}${curve(far)}L${point(from, far.at(-1)![1])}Z`,
    from, to, places: banks.map(({ at }) => (at - from) / (to - from)),
  };
}
