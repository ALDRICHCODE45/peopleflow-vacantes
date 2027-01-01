import type { Column, Definition } from "../definition";
import { indexOf, loose, withClient } from "../edit";
import type { Selection } from "../selection";

/**
 * Where everything goes, in the pixels of the screen. The whole path fits while it can, with the columns smaller and closer; then it
 * is looked at by parts, closer or moved to a side. Words keep their size: only the distances grow.
 */
export interface Geometry {
  width: number; height: number; /** What a panel leaves free. */ room: number; /** Where the path starts and ends: outside of what is seen when it does not fit. */ from: number; to: number; /** It goes on at some side. */ moves: boolean;
  zoom: number; /** Small tiles. */ small: boolean; /** So close that only the icons fit. */ far: boolean; /** Little room above the path: the card of the client says less. */ low: boolean;
  tile: number; /** Between two columns with nothing more between them. */ pitch: number; xs: readonly number[]; base: number; above: number; below: number; card: number;
}
/** How it is looked at. `zoom` null: whole. `x`: how far it was moved. `panel`: what an open panel takes at the right. */
export interface View { zoom: number | null; x: number; panel?: number }
export const WHOLE: View = { zoom: null, x: 0 };

/** Left of the first column go the names of the two rows; the panel covers the right when it is open. */
const LEFT = 150, RIGHT = 34, DOCK = 96;
export const PANEL = 396;
/** Below this width the path goes down instead. */
export const NARROW = 900;
/** From a column to the next one at 100 %. `LEAST`: closer than that their names are not read. */
const UNIT = 176, WIDEST = 216 / UNIT, LEAST = 72 / UNIT, FITS = 68 / UNIT, CLOSEST = 1.5;
const TILES = [84, 68, 56, 48];
const tileOf = (zoom: number, height: number) => { const pitch = UNIT * zoom; return pitch < 92 ? 48 : pitch < 118 ? 56 : height < 640 || pitch < 136 ? 68 : 84; };

const lengthOf = (spaces: readonly number[]) => UNIT * (spaces.length - 1) + spaces.slice(1).reduce((sum, space) => sum + space, 0);
function wholeOf(width: number, height: number, spaces: readonly number[]): number {
  let zoom = LEAST;
  for (const tile of TILES) { zoom = Math.min(WIDEST, (width - LEFT - RIGHT - tile) / lengthOf(spaces)); if (tileOf(zoom, height) >= tile) break; }
  // One that almost fits is fitted: nothing is left cut at the edge for a few points.
  return zoom >= FITS ? zoom : Math.max(LEAST, zoom);
}
export const limitsOf = (width: number, height: number, spaces: readonly number[]) => { const whole = wholeOf(width, height, spaces); return { least: whole, most: Math.max(CLOSEST, whole) }; };

/** `columns`: how many there are, or how much more room each one has before it. */
export function measure(width: number, height: number, columns: number | readonly number[], view: View = WHOLE): Geometry {
  const spaces = typeof columns === "number" ? Array<number>(columns).fill(0) : columns, room = width - (view.panel ?? 0), { least, most } = limitsOf(width, height, spaces);
  const zoom = Math.min(most, Math.max(least, view.zoom ?? least)), tile = tileOf(zoom, height), pitch = UNIT * zoom, small = tile < 84, far = tile < 68, low = small || height < 770, path = lengthOf(spaces) * zoom, free = height - DOCK;
  const world = LEFT + tile + path + RIGHT, moves = world > room + 0.5, from = moves ? Math.min(0, Math.max(room - world, view.x)) : 0, start = from + LEFT + tile / 2 + (moves ? 0 : (width - world) / 2);
  const off = small ? 124 : 158, base = Math.round(small ? Math.max(318, Math.min(free * 0.6, 400)) : Math.min(free * 0.61, 490));
  let along = 0;
  const xs = spaces.map((space, index) => start + (along += index ? (UNIT + space) * zoom : 0));
  return { width, height, room, from, to: moves ? from + world : width, moves, zoom, small, far, low, tile, pitch, xs, base, above: base - off - (small ? 10 : 0), below: Math.min(base + off + 4, height - DOCK - 48), card: far ? 42 : low ? 76 : 128 };
}

export const xOf = (g: Geometry, index: number) => g.xs[index];
/** Closer or farther without moving what is at `at`, which is where the pointer is. */
export function zoomed(g: Geometry, spaces: readonly number[], zoom: number, at: number, panel = 0): View {
  const { least, most } = limitsOf(g.width, g.height, spaces), next = Math.min(most, Math.max(least, zoom));
  if (next <= least + 0.001) return WHOLE;
  return { zoom: next, x: at - (at - g.xs[0]) / g.zoom * next - LEFT - tileOf(next, g.height) / 2, panel };
}
/** With a panel open, what is being changed goes to the middle of what the panel leaves free, close enough to be read. */
export function focused(g: Geometry, definition: Definition, { piece, column }: Selection): View {
  const spaces = definition.columns.map(({ space = 0 }) => space), zoom = Math.max(g.zoom, 1), near = measure(g.width, g.height, spaces, { zoom, x: 0, panel: PANEL }), free = loose(definition);
  const away = (piece === "client" || piece === "portal") ? free.client : piece === "interview" && free.interview;
  const middle = away ? (looseSide(near, definition) === "left" ? near.from : near.to) : xOf(near, indexOf(definition, column));
  return { zoom, x: (g.width - PANEL) / 2 - middle, panel: PANEL };
}
/** Where the client takes part, the path rises a little towards them. */
export const yOf = (g: Geometry, column: Column) => g.base - (withClient(column) ? 26 : 0);
export const curve = (x1: number, y1: number, x2: number, y2: number) => { const half = (x2 - x1) / 2; return `M${x1} ${y1}C${x1 + half} ${y1} ${x2 - half} ${y2} ${x2} ${y2}`; };
/** How far what hangs from a column is from what hangs beside it: never out of the room of its column. */
const apart = (g: Geometry, count: number) => Math.min(66, (g.pitch - 8) / count);
/** The places of what hangs from a column, one beside the other. */
export const spread = (g: Geometry, x: number, count: number) => Array.from({ length: count }, (_, place) => x + (place - (count - 1) / 2) * apart(g, count));
/** How big those are, so that they never touch, and whether what they say fits below without writing over each other. */
export function hung(g: Geometry, texts: readonly string[]): { size: number; words: boolean; close: boolean } {
  const room = apart(g, texts.length), close = texts.length > 1 && room < 66, [first = 0, second = first] = texts.map(text => text.length).sort((a, b) => b - a);
  return { size: Math.round(Math.max(Math.min(24, room - 2), Math.min(g.far ? 36 : 50, room - 5))), words: texts.length < 2 ? first * 6.8 <= g.pitch * 1.25 : ((first + second) / 2) * (close ? 5.9 : 6.8) <= room, close };
}

/** One way back, and how high its two columns are. Its words go in the gap before the column that it leaves. */
export interface Way { from: number; to: number; tops: readonly [number, number]; /** A rule already speaks in the gap before the column that it leaves. */ taken?: boolean }
export interface WayBack { path: string; tip: string; words: [number, number]; /** Whether «Dice que no» fits without covering the line. */ said: boolean }
/**
 * The ways back go over the path, in the row of what PeopleFlow does, because it is who takes them back: under its pieces and over the
 * words of the rules. Two that share a stretch and end in different columns go one over the other, the short one closer to the path.
 */
export function waysBack(g: Geometry, ways: readonly Way[]): WayBack[] {
  const middle = g.base - (g.small ? 99 : 118), step = g.small ? 9 : 14, long = ({ from, to }: Way) => from - to;
  const lanes = ways.map((way, index) => ways.filter((other, place) => other.to !== way.to && other.to < way.from && way.to < other.from && (long(other) < long(way) || long(other) === long(way) && place < index)).length);
  // Each one speaks in a gap of its own, as close as it can to the column that it leaves; who has fewer chooses first.
  const gaps = ways.map(way => Array.from({ length: long(way) }, (_, back) => way.from - back).filter(gap => !way.taken || long(way) === 1 || gap !== way.from)), speaks: number[] = [];
  for (const index of ways.map((_, place) => place).sort((a, b) => gaps[a].length - gaps[b].length)) speaks[index] = gaps[index].find(gap => !speaks.includes(gap)) ?? gaps[index][0];
  const highest = Math.max(0, ...lanes);
  return ways.map(({ from, to, tops: [leaves, arrives] }, index) => {
    // It leaves at the left of the two lines of the client.
    const y = middle + (highest / 2 - lanes[index]) * step, x1 = xOf(g, from) - 28, x2 = xOf(g, to) + 10, end = arrives - 9;
    return { path: `M${x1} ${leaves - 6}V${y + 12}Q${x1} ${y} ${x1 - 12} ${y}H${x2 + 12}Q${x2} ${y} ${x2} ${y + 12}V${end - 2}`, tip: `M${x2 - 5} ${end - 6}l5 6l5 -6`, words: [xOf(g, speaks[index]) - g.pitch / 2 - 8, y], said: x1 - x2 > 130 };
  });
}

/** Which place of the path is under the pointer: a column, or the gap before one. */
export const columnAt = (g: Geometry, x: number) => g.xs.reduce((best, at, index) => Math.abs(at - x) < Math.abs(g.xs[best] - x) ? index : best, 0);
export const gapAt = (g: Geometry, x: number, count: number) => Math.max(1, Math.min(count - 1, g.xs.filter(at => at <= x).length));

export interface Zone { from: number; to: number; left: number; width: number; height: number; approval: number | null; /** All the columns that ask the client, where the lines go up and down. */ asking: number[]; card: number; /** The middle of the card of the client. */ middle: number }
export const ZONE_TOP = 14, CARD_TOP = 46;
/** The two dashed lines go this far at each side of the middle of their column. */
export const ARROWS = 15;

/**
 * The columns where the client takes part, together when they follow each other. The card of the client has the width that its
 * words ask for: over a single column it goes out by both sides, and over several it stays inside, over the one that asks.
 */
export function zones(g: Geometry, columns: Column[]): Zone[] {
  const groups: [number, number][] = [];
  columns.forEach((column, index) => {
    const last = groups.at(-1);
    if (withClient(column)) { if (last?.[1] === index - 1) last[1] = index; else groups.push([index, index]); }
  });
  return groups.map(([from, to]) => {
    const left = xOf(g, from) - g.pitch / 2 + 6, width = xOf(g, to) + g.pitch / 2 - 6 - left, asking = columns.flatMap((column, index) => index >= from && index <= to && column.purpose === "client_approval" ? [index] : []);
    const wide = g.far ? 124 : g.low ? 220 : 288, span = asking.length ? xOf(g, asking.at(-1)!) - xOf(g, asking[0]) : 0, least = span + 2 * (ARROWS + 12);
    const card = to > from ? Math.max(least, Math.min(Math.max(wide, least), width - 20)) : wide, edge = card / 2 + 14;
    // What goes up and down between them always ends at the card, also when the ones that ask are at one side of many.
    const asks = asking.length ? xOf(g, asking[0]) + span / 2 : left + width / 2, inside = card / 2 + 10, reach = (card - least) / 2;
    const over = to > from ? Math.max(asks - reach, Math.min(asks + reach, Math.max(left + inside, Math.min(left + width - inside, asks)))) : left + width / 2;
    return { from, to, left, width, height: g.below + 72 - ZONE_TOP, approval: asking[0] ?? null, asking, card, middle: Math.max(g.from + edge, Math.min(g.to - edge, over)) };
  });
}

/** What is for every vacancy goes above the path, on the side where the client's zone is not. */
export function looseSide(g: Geometry, definition: Definition): "left" | "right" {
  const zone = zones(g, definition.columns)[0];
  return zone && zone.left + zone.width / 2 > (g.from + g.to) / 2 ? "left" : "right";
}

/** With a panel open, what is being changed comes closer, and to the middle of what the panel leaves free. */
export function camera(g: Geometry, definition: Definition, { piece: open, column }: Selection): { x: number; y: number; scale: number } {
  const piece = open === "portal" ? "client" : open;
  const scale = 1.14, room = g.width - PANEL, free = loose(definition), away = piece === "client" ? free.client : piece === "interview" && free.interview;
  const x = away ? (looseSide(g, definition) === "left" ? LEFT + 200 : g.width - RIGHT - 200) : xOf(g, indexOf(definition, column)), y = away ? 40 : piece === "client" ? g.above - 20 : g.base;
  return { scale, x: Math.min(12, Math.max(room - g.width * scale + 40, room / 2 - x * scale)), y: Math.min(0, Math.max(g.height - 16 - (g.below + 74) * scale, g.height * 0.47 - y * scale)) };
}
