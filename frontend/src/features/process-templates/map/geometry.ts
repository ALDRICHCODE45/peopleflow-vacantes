import type { Column, Definition } from "../definition";
import { indexOf, loose, withClient } from "../edit";
import type { Selection } from "../selection";

/** Where everything goes. The whole path always fits: with less room the columns are smaller and closer, and nothing scrolls. */
export interface Geometry { width: number; height: number; small: boolean; /** Little room above the path: the card of the client says less. */ low: boolean; tile: number; pitch: number; first: number; base: number; above: number; below: number; card: number }

/** Left of the first column go the names of the two rows; the panel covers the right when it is open. */
const LEFT = 150, RIGHT = 34, PANEL = 396, DOCK = 96;
/** Below this width the path goes down instead. */
export const NARROW = 900;

export function measure(width: number, height: number, count: number): Geometry {
  const pitchOf = (tile: number) => Math.min(216, (width - LEFT - RIGHT - tile) / (count - 1)), free = height - DOCK;
  const small = height < 640 || pitchOf(84) < 136, tile = small ? 68 : 84, pitch = pitchOf(tile), off = small ? 124 : 158;
  const base = Math.round(small ? Math.max(318, Math.min(free * 0.6, 400)) : Math.min(free * 0.61, 490));
  const low = small || height < 770;
  return { width, height, small, low, tile, pitch, first: LEFT + tile / 2 + (width - LEFT - RIGHT - tile - pitch * (count - 1)) / 2, base, above: base - off - (small ? 10 : 0), below: Math.min(base + off + 4, height - DOCK - 48), card: low ? 76 : 128 };
}

export const xOf = (g: Geometry, index: number) => g.first + index * g.pitch;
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
  return { size: Math.round(Math.max(24, Math.min(50, room - 5))), words: texts.length < 2 || ((first + second) / 2) * (close ? 5.9 : 6.8) <= room, close };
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
export const columnAt = (g: Geometry, x: number) => Math.round((x - g.first) / g.pitch);
export const gapAt = (g: Geometry, x: number, count: number) => Math.max(1, Math.min(count - 1, Math.floor((x - g.first) / g.pitch) + 1));

export interface Zone { from: number; to: number; left: number; width: number; height: number; approval: number | null; card: number; /** The middle of the card of the client. */ middle: number }
export const ZONE_TOP = 14, CARD_TOP = 46;

/**
 * The columns where the client takes part, together when they follow each other. The card of the client has the width that its
 * words ask for: over a single column it goes out by both sides, and over several it stays inside.
 */
export function zones(g: Geometry, columns: Column[]): Zone[] {
  const groups: [number, number][] = [];
  columns.forEach((column, index) => {
    const last = groups.at(-1);
    if (withClient(column)) { if (last?.[1] === index - 1) last[1] = index; else groups.push([index, index]); }
  });
  return groups.map(([from, to]) => {
    const left = xOf(g, from) - g.pitch / 2 + 6, width = g.pitch * (to - from + 1) - 12, approval = columns.findIndex((column, index) => index >= from && index <= to && column.purpose === "client_approval");
    const wide = g.low ? 220 : 288, card = to > from ? Math.min(wide, width - 20) : wide, edge = card / 2 + 14;
    return { from, to, left, width, height: g.below + 72 - ZONE_TOP, approval: approval < 0 ? null : approval, card, middle: Math.max(edge, Math.min(g.width - edge, left + width / 2)) };
  });
}

/** What is for every vacancy goes above the path, on the side where the client's zone is not. */
export function looseSide(g: Geometry, definition: Definition): "left" | "right" {
  const zone = zones(g, definition.columns)[0];
  return zone && zone.left + zone.width / 2 > g.width / 2 ? "left" : "right";
}

/** With a panel open, what is being changed comes closer, and to the middle of what the panel leaves free. */
export function camera(g: Geometry, definition: Definition, { piece: open, column }: Selection): { x: number; y: number; scale: number } {
  const piece = open === "portal" ? "client" : open;
  const scale = 1.14, room = g.width - PANEL, free = loose(definition), away = piece === "client" ? free.client : piece === "interview" && free.interview;
  const x = away ? (looseSide(g, definition) === "left" ? LEFT + 200 : g.width - RIGHT - 200) : xOf(g, indexOf(definition, column)), y = away ? 40 : piece === "client" ? g.above - 20 : g.base;
  return { scale, x: Math.min(12, Math.max(room - g.width * scale + 40, room / 2 - x * scale)), y: Math.min(0, Math.max(g.height - 16 - (g.below + 74) * scale, g.height * 0.47 - y * scale)) };
}
