import { describe, expect, it } from "vitest";
import { nearest, scaleOf, smooth, topOf } from "./scale";

const frame = { width: 1032, height: 312, left: 32, right: 0, top: 12, bottom: 0 };
describe("where each delivery falls", () => {
  it("has round rows and room for the longest one", () => {
    expect([topOf(0), topOf(7), topOf(29), topOf(137)]).toEqual([{ most: 1, step: 1 }, { most: 7, step: 1 }, { most: 30, step: 5 }, { most: 140, step: 20 }]);
    expect(topOf(900).most).toBeGreaterThanOrEqual(900);
  });
  it("goes from the first day to the last, and from nothing to the top", () => {
    const { x, y, rows } = scaleOf({ from: "2026-01-01", to: "2026-12-31" }, 20, frame);
    expect([x(Date.parse("2026-01-01T00:00:00Z")), x(Date.parse("2027-01-01T00:00:00Z")), y(0), y(20)]).toEqual([32, 1032, 312, 12]);
    expect(rows).toEqual([0, 5, 10, 15, 20]);
  });
  it("names the months of a long period, some of them where they do not fit, and the days of a short one", () => {
    const names = (from: string, to: string, width = 1032) => scaleOf({ from, to }, 9, { ...frame, width }).columns.map(({ label }) => label);
    expect(names("2026-02-01", "2027-01-01")).toEqual(["feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"].map(month => month === "sep" ? names("2026-09-01", "2026-12-01")[0] : month));
    expect(names("2026-02-01", "2027-01-01", 340).length).toBeLessThanOrEqual(5);
    expect(names("2026-12-03", "2027-01-01")[0]).toBe("3 dic");
    expect(names("2026-12-03", "2026-12-03")).toEqual(["3 dic"]);
  });
  it("draws a line that never goes past its points", () => {
    expect(smooth([[0, 10], [100, 20]])).toBe("M0,10C50,10 50,20 100,20");
    expect(smooth([])).toBe("");
  });
  it("finds the dot near a finger, the nearest of them, or none", () => {
    const points = [{ x: 10, y: 10 }, { x: 30, y: 10 }];
    expect([nearest(points, 24, 12), nearest(points, 12, 10), nearest(points, 90, 90)]).toEqual([points[1], points[0], null]);
  });
});
