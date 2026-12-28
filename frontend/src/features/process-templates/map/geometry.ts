import type { Column, Definition } from "../definition";
import { indexOf, loose, withClient } from "../edit";
import type { Selection } from "../selection";

/** Where everything goes. The whole path always fits: with less room the columns are smaller and closer, and nothing scrolls. */
export interface Geometry { width: number; height: number; small: boolean; tile: number; pitch: number; first: number; base: number; above: number; below: number; card: number }

/** Left of the first column go the names of the two rows; the panel covers the right when it is open. */
const LEFT = 150, RIGHT = 34, PANEL = 396, DOCK = 96;
/** Below this width the path goes down instead. */
export const NARROW = 900;

export function measure(width: number, height: number, count: number): Geometry {
  const pitchOf = (tile: number) => Math.min(176, (width - LEFT - RIGHT - tile) / (count - 1)), free = height - DOCK;
  const small = height < 770 || pitchOf(84) < 136, tile = small ? 68 : 84, pitch = pitchOf(tile), off = small ? 124 : 158;
  const base = Math.round(small ? Math.max(318, Math.min(free * 0.6, 400)) : Math.min(free * 0.61, 490));
  return { width, height, small, tile, pitch, first: LEFT + tile / 2 + (width - LEFT - RIGHT - tile - pitch * (count - 1)) / 2, base, above: base - off, below: base + off + 4, card: small ? 76 : 128 };
}

export const xOf = (g: Geometry, index: number) => g.first + index * g.pitch;
/** Where the client takes part, the path rises a little towards them. */
export const yOf = (g: Geometry, column: Column) => g.base - (withClient(column) ? 26 : 0);
export const curve = (x1: number, y1: number, x2: number, y2: number) => { const half = (x2 - x1) / 2; return `M${x1} ${y1}C${x1 + half} ${y1} ${x2 - half} ${y2} ${x2} ${y2}`; };
/** The places of what hangs from a column, one beside the other. */
export const spread = (g: Geometry, x: number, count: number) => Array.from({ length: count }, (_, place) => x + (place - (count - 1) / 2) * Math.min(66, (g.pitch / count) * 1.08));

/** Which place of the path is under the pointer: a column, or the gap before one. */
export const columnAt = (g: Geometry, x: number) => Math.round((x - g.first) / g.pitch);
export const gapAt = (g: Geometry, x: number, count: number) => Math.max(1, Math.min(count - 1, Math.floor((x - g.first) / g.pitch) + 1));

export interface Zone { from: number; to: number; left: number; width: number; height: number; approval: number | null; card: number }
export const ZONE_TOP = 14, CARD_TOP = 46;

/** The columns where the client takes part, together when they follow each other. */
export function zones(g: Geometry, columns: Column[]): Zone[] {
  const groups: [number, number][] = [];
  columns.forEach((column, index) => {
    const last = groups.at(-1);
    if (withClient(column)) { if (last?.[1] === index - 1) last[1] = index; else groups.push([index, index]); }
  });
  return groups.map(([from, to]) => {
    const left = xOf(g, from) - g.pitch / 2 + 6, width = g.pitch * (to - from + 1) - 12, approval = columns.findIndex((column, index) => index >= from && index <= to && column.purpose === "client_approval");
    return { from, to, left, width, height: g.below + 72 - ZONE_TOP, approval: approval < 0 ? null : approval, card: Math.min(width - 24, 288) };
  });
}

/** What is for every vacancy goes above the path, on the side where the client's zone is not. */
export function looseSide(g: Geometry, definition: Definition): "left" | "right" {
  const zone = zones(g, definition.columns)[0];
  return zone && zone.left + zone.width / 2 > g.width / 2 ? "left" : "right";
}

/** With a panel open, what is being changed comes closer, and to the middle of what the panel leaves free. */
export function camera(g: Geometry, definition: Definition, { piece, column }: Selection): { x: number; y: number; scale: number } {
  const scale = 1.14, room = g.width - PANEL, free = loose(definition), away = piece === "client" ? free.client : piece === "interview" && free.interview;
  const x = away ? (looseSide(g, definition) === "left" ? LEFT + 200 : g.width - RIGHT - 200) : xOf(g, indexOf(definition, column)), y = away ? 40 : piece === "client" ? g.above - 20 : g.base;
  return { scale, x: Math.min(12, Math.max(room - g.width * scale + 40, room / 2 - x * scale)), y: Math.min(0, Math.max(g.height - 16 - (g.below + 74) * scale, g.height * 0.47 - y * scale)) };
}
