import { describe, expect, it } from "vitest";
import type { Definition } from "../definition";
import { hanging } from "../edit";
import { approval, direct } from "../testing";
import { camera, columnAt, gapAt, looseSide, measure, spread, xOf, yOf, zones } from "./geometry";

/** The room of the map beside the menu: a big screen, a laptop, a small one, and the least it takes. */
const ROOMS = [[1880, 900], [1140, 760], [980, 580], [901, 560]] as const;
const each = (check: (definition: Definition, width: number, height: number) => void) => { for (const definition of [direct, approval]) for (const [width, height] of ROOMS) check(definition, width, height); };

describe("the map", () => {
  it("always fits, without touching the names of the rows or the pieces of the foot", () => each((definition, width, height) => {
    const g = measure(width, height, definition.columns.length), last = definition.columns.length - 1;
    expect(xOf(g, 0) - g.tile / 2).toBeGreaterThanOrEqual(150);
    expect(xOf(g, last) + g.tile / 2).toBeLessThanOrEqual(width - 34 + 0.01);
    expect(g.pitch).toBeGreaterThan(g.tile);
    expect(g.above).toBeGreaterThan(110);
    expect(g.below + 74).toBeLessThanOrEqual(height);
  }));

  it("puts what hangs from a column in its own room", () => each((definition, width, height) => {
    const g = measure(width, height, definition.columns.length), places = spread(g, 0, 2);
    expect(places[1] - places[0]).toBeGreaterThanOrEqual(50);
    expect(places[1] - places[0]).toBeLessThanOrEqual(66);
    expect(definition.columns.every(column => hanging(definition, column).above.length < 3)).toBe(true);
  }));

  it("joins the columns of the client in one zone, and separates them when they are apart", () => {
    const g = measure(1140, 760, 8), [zone, ...rest] = zones(g, approval.columns);
    expect([zone.from, zone.to, zone.approval, rest.length]).toEqual([4, 5, 4, 0]);
    expect(zone.card).toBeLessThanOrEqual(zone.width - 24);
    const apart = approval.columns.toSpliced(5, 1).toSpliced(1, 0, approval.columns[5]);
    expect(zones(g, apart).map(one => [one.from, one.to, one.approval])).toEqual([[1, 1, null], [5, 5, 5]]);
    expect(zones(g, direct.columns)).toEqual([]);
    expect(yOf(g, approval.columns[4])).toBeLessThan(yOf(g, approval.columns[3]));
  });

  it("puts what is for every vacancy where the client's zone is not", () => {
    const g = measure(1140, 760, 6), interview = approval.columns[5], at = (index: number) => ({ ...direct, columns: direct.columns.toSpliced(index, 0, interview) });
    expect([looseSide(g, direct), looseSide(g, at(1)), looseSide(g, at(4))]).toEqual(["right", "right", "left"]);
  });

  it("knows what is under the pointer", () => {
    const g = measure(1140, 760, 5);
    for (let index = 0; index < 5; index++) expect(columnAt(g, xOf(g, index) + 20)).toBe(index);
    expect([gapAt(g, xOf(g, 1) + 30, 5), gapAt(g, 0, 5), gapAt(g, 9999, 5)]).toEqual([2, 1, 4]);
  });

  it("brings closer what is chosen, always beside the panel", () => each((definition, width, height) => {
    const g = measure(width, height, definition.columns.length);
    definition.columns.forEach((column, index) => {
      const seen = camera(g, definition, { piece: "column", column: column.key }), x = xOf(g, index) * seen.scale + seen.x, y = yOf(g, column) * seen.scale + seen.y;
      expect(x - g.tile / 2).toBeGreaterThanOrEqual(0);
      expect(x + g.tile / 2).toBeLessThanOrEqual(width - 372);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(height);
    });
  }));
});
