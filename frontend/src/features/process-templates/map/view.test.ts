import { describe, expect, it } from "vitest";
import { approval, direct } from "../testing";
import { focused, limitsOf, measure, PANEL, WHOLE, zoomed } from "./geometry";

const long = Array<number>(17).fill(0), at = (g: ReturnType<typeof measure>, index: number) => (g.xs[index] - g.from) / (g.to - g.from);

describe("how the map is looked at", () => {
  it("opens whole, and a path that almost fits is fitted instead of cut", () => {
    for (const width of [1092, 1160, 1400, 1900]) {
      const g = measure(width, 640, 13);
      expect(g.moves).toBe(false);
      expect(g.xs.at(-1)! + g.tile / 2).toBeLessThanOrEqual(width - 34 + 0.01);
    }
  });
  it("never puts the names over each other: with seventeen columns in a laptop it goes on to the right", () => {
    const g = measure(1100, 620, long);
    expect(g.pitch).toBeGreaterThanOrEqual(68);
    expect(g.moves).toBe(true);
    expect(g.from).toBe(0);
    expect(g.to).toBeGreaterThan(1100);
  });
  it("comes closer without moving what is under the pointer, and never past its limits", () => {
    const g = measure(1600, 800, long), { most } = limitsOf(1600, 800, long), pointer = g.xs[8], near = measure(1600, 800, long, zoomed(g, long, g.zoom * 1.6, pointer));
    expect(near.zoom).toBeCloseTo(g.zoom * 1.6);
    expect(near.xs[8]).toBeCloseTo(pointer, 0);
    expect(measure(1600, 800, long, zoomed(g, long, 99, pointer)).zoom).toBeCloseTo(most);
    expect(zoomed(near, long, 0.01, pointer)).toEqual(WHOLE);
  });
  it("stops at both ends", () => {
    const view = { zoom: 1.2 }, start = measure(1400, 800, long, { ...view, x: 5000 }), end = measure(1400, 800, long, { ...view, x: -99999 });
    expect(start.from).toBe(0);
    expect(end.to).toBeCloseTo(1400);
    expect(at(start, 3)).toBeCloseTo(at(end, 3));
  });
  it("gives the room that was asked for before that column, and nowhere else", () => {
    const g = measure(3000, 800, [0, 0, 200, 0, 0], { zoom: 1, x: 0 });
    expect(g.xs.slice(1).map((x, index) => Math.round((x - g.xs[index]) / g.zoom))).toEqual([176, 376, 176, 176]);
  });
  it("takes what is opened to the middle of what the panel leaves free, where it can be read", () => {
    for (const definition of [direct, approval]) for (const width of [1100, 1440, 1900]) {
      const spaces = definition.columns.map(() => 0), g = measure(width, 760, spaces), { key: column } = definition.columns[3];
      const seen = measure(width, 760, spaces, focused(g, definition, { piece: "column", column }));
      expect(seen.zoom).toBeGreaterThanOrEqual(1);
      expect(seen.room).toBe(width - PANEL);
      expect(seen.xs[3]).toBeGreaterThan(seen.tile / 2);
      expect(seen.xs[3]).toBeLessThan(seen.room - seen.tile / 2);
    }
  });
});
