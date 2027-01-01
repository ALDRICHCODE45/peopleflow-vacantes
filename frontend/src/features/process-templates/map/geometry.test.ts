import { describe, expect, it } from "vitest";
import type { Definition } from "../definition";
import { hanging } from "../edit";
import { approval, direct } from "../testing";
import { ARROWS, camera, columnAt, gapAt, hung, looseSide, measure, spread, waysBack, xOf, yOf, zones } from "./geometry";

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
    // What the pieces of below say is over the foot, and they do not touch the names of the columns.
    expect(g.below + 48).toBeLessThanOrEqual(height - 96);
    expect(g.below - 25).toBeGreaterThanOrEqual(g.base + g.tile / 2 + 38);
  }));

  it("puts what hangs from a column in its own room", () => each((definition, width, height) => {
    const g = measure(width, height, definition.columns.length);
    for (const count of [1, 2, 3]) {
      const places = spread(g, 0, count), { size } = hung(g, Array(count).fill("Checklist"));
      expect(places.at(-1)! - places[0] + size).toBeLessThanOrEqual(g.pitch);
      expect(size).toBeGreaterThanOrEqual(24);
      for (let one = 1; one < count; one++) expect(places[one] - places[one - 1]).toBeGreaterThan(size);
    }
    expect(definition.columns.every(column => hanging(definition, column).above.length <= 3)).toBe(true);
  }));

  it("says what each piece is when there is room for it, and otherwise only when it is looked at", () => {
    const wide = measure(1700, 900, 6), close = measure(1010, 640, 8);
    expect([hung(wide, ["Checklist", "3 días"]).words, hung(close, ["Entregado"]).words, hung(close, ["Checklist", "3 días"]).words, hung(close, ["Checklist", "3 días", "Entregado"]).words]).toEqual([true, true, true, false]);
  });

  it("gives the client's card the width of its words also over a single column, always inside and off what is for every vacancy", () => {
    const [own] = approval.columns.filter(column => column.purpose === "client_approval");
    for (const [width, height] of ROOMS) for (let index = 1; index < 5; index++) {
      const columns = direct.columns.toSpliced(index, 0, own), g = measure(width, height, columns.length), [zone] = zones(g, columns), from = zone.middle - zone.card / 2, to = zone.middle + zone.card / 2;
      expect(zone.card).toBeGreaterThanOrEqual(220);
      expect(from).toBeGreaterThanOrEqual(0); expect(to).toBeLessThanOrEqual(width);
      // The two dashed lines leave from below it.
      expect(Math.abs(xOf(g, index) - zone.middle)).toBeLessThanOrEqual(zone.card / 2 - 30);
      if (looseSide(g, { ...direct, columns }) === "left") expect(from).toBeGreaterThanOrEqual(340); else expect(to).toBeLessThanOrEqual(width - 34 - 190);
    }
  });

  it("keeps the client's card over the column that asks, however many columns the client takes part in", () => {
    const [asks] = approval.columns.filter(column => column.purpose === "client_approval"), { columns: [, , , , , talks] } = approval;
    for (const [width, height] of ROOMS) for (const many of [1, 2, 3, 4]) for (let place = 0; place <= many; place++) {
      const own = Array(many + 1).fill(talks).with(place, asks), columns = direct.columns.toSpliced(2, 0, ...own), g = measure(width, height, columns.length), [zone] = zones(g, columns), x = xOf(g, 2 + place);
      expect(zone.approval).toBe(2 + place);
      for (const line of [x - ARROWS, x + ARROWS]) { expect(line).toBeGreaterThan(zone.middle - zone.card / 2 + 10); expect(line).toBeLessThan(zone.middle + zone.card / 2 - 10); }
      // And inside its zone, but for the little that the closest columns ask for.
      expect(zone.middle - zone.card / 2).toBeGreaterThanOrEqual(zone.left - 4); expect(zone.middle + zone.card / 2).toBeLessThanOrEqual(zone.left + zone.width + 4);
    }
  });

  it("covers two columns in a row that ask, or two with another between them", () => {
    const [asks] = approval.columns.filter(column => column.purpose === "client_approval"), { columns: [, , , , , talks] } = approval;
    for (const [width, height] of ROOMS) for (const own of [[asks, asks], [asks, talks, asks], [talks, asks, asks, talks]]) {
      const columns = direct.columns.toSpliced(2, 0, ...own), g = measure(width, height, columns.length), [zone] = zones(g, columns);
      expect(zone.asking).toHaveLength(2);
      for (const index of zone.asking) for (const line of [xOf(g, index) - ARROWS, xOf(g, index) + ARROWS]) { expect(line).toBeGreaterThan(zone.middle - zone.card / 2 + 10); expect(line).toBeLessThan(zone.middle + zone.card / 2 - 10); }
    }
  });

  it("joins the columns of the client in one zone, and separates them when they are apart", () => {
    const g = measure(1140, 760, 8), [zone, ...rest] = zones(g, approval.columns);
    expect([zone.from, zone.to, zone.approval, rest.length]).toEqual([4, 5, 4, 0]);
    const apart = approval.columns.toSpliced(5, 1).toSpliced(1, 0, approval.columns[5]);
    expect(zones(g, apart).map(one => [one.from, one.to, one.approval])).toEqual([[1, 1, null], [5, 5, 5]]);
    expect(zones(g, direct.columns)).toEqual([]);
    expect(yOf(g, approval.columns[4])).toBeLessThan(yOf(g, approval.columns[3]));
  });

  it("puts what is for every vacancy where the client's zone is not", () => {
    const g = measure(1140, 760, 6), interview = approval.columns[5], at = (index: number) => ({ ...direct, columns: direct.columns.toSpliced(index, 0, interview) });
    expect([looseSide(g, direct), looseSide(g, at(1)), looseSide(g, at(4))]).toEqual(["right", "right", "left"]);
  });

  it("draws the ways back over the path, between the words of its rules and what PeopleFlow does", () => {
    for (const [width, height] of ROOMS) {
      const g = measure(width, height, 7), half = g.tile / 2, top = g.base - half, way = (from: number, to: number) => ({ from, to, tops: [top - 26, top] as const });
      const [long, short] = waysBack(g, [way(3, 0), way(4, 2)]);
      // Under the pieces of above, and over the tile that they leave.
      for (const { words: [, y] } of [long, short]) { expect(y).toBeGreaterThan(g.above + 25); expect(y).toBeLessThan(top - 26 - 20); }
      expect(long.words[1]).toBeLessThan(short.words[1]);
      expect(long.words[0]).toBeGreaterThan(xOf(g, 2)); expect(long.words[0]).toBeLessThan(xOf(g, 3));
      // Where a rule already speaks, its words go one gap before.
      expect(waysBack(g, [{ ...way(3, 0), taken: true }])[0].words[0]).toBeLessThan(xOf(g, 2));
      expect(waysBack(g, [{ ...way(3, 2), taken: true }])[0].words[0]).toBeGreaterThan(xOf(g, 2));
      // The point of the arrow stops before the column where they go back to.
      expect(Number(long.path.split("V").at(-1))).toBeLessThan(top - 6);
      // Two as long as each other that cross: neither their lines nor their words go one over the other.
      const [left, right] = waysBack(g, [way(3, 1), { ...way(4, 2), taken: true }]);
      expect(Math.abs(left.words[1] - right.words[1])).toBeGreaterThanOrEqual(9);
      expect(Math.abs(left.words[0] - right.words[0])).toBeGreaterThanOrEqual(g.pitch - 1);
      // Two that end in the same place are one line.
      const [one, other] = waysBack(g, [way(3, 1), way(4, 1)]);
      expect(one.words[1]).toBe(other.words[1]);
    }
    const close = measure(980, 580, 8), tops = [200, 226] as const;
    expect(waysBack(close, [{ from: 3, to: 2, tops }, { from: 3, to: 0, tops }]).map(({ said }) => said)).toEqual([false, true]);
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
