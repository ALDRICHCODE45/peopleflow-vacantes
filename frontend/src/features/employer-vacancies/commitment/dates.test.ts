import { expect, it } from "vitest";
import { businessDaysTo, lineOf } from "./dates";

const at = (today: string, ...dates: (string | null)[]) => lineOf(today, dates.map((date, i) => ({ label: `L${i}`, date })));

it("counts business days as the board does: without today, without the days off", () => {
  // From the last day of the year to January 8th: the 1st, and a weekend, are off.
  expect(businessDaysTo("2026-12-31", "2027-01-08", ["2027-01-01", "2027-01-02", "2027-01-03"])).toBe(5);
  expect(businessDaysTo("2026-12-31", "2026-12-31", [])).toBe(0); expect(businessDaysTo("2027-01-02", "2027-01-04", ["2027-01-02", "2027-01-03"])).toBe(1);
});
it("puts each date in its real place, with today among them", () => {
  const line = at("2027-01-11", "2027-01-01", "2027-01-21", "2027-02-10")!;
  expect(line.moments.map(({ at }) => at)).toEqual([0, 50, 100]); expect(line.today).toBe(25);
});
it("keeps room for the labels of dates that are close, and today stays between the same two", () => {
  for (const dates of [["2027-01-01", "2027-01-02", "2027-03-01"], ["2027-01-01", "2027-02-27", "2027-02-28"], ["2027-01-01", "2027-01-02", "2027-01-03"]]) {
    const line = at("2027-01-02", ...dates)!;
    for (const key of ["at", "atNarrow"] as const) {
      const places = line.moments.map(moment => moment[key]);
      expect(places.every(place => place >= 0 && place <= 100)).toBe(true);
      expect(Math.min(places[1] - places[0], places[2] - places[1])).toBeGreaterThanOrEqual(key === "at" ? 13.99 : 33.99);
    }
    expect(line.today).toBeGreaterThanOrEqual(line.moments[0].at); expect(line.today).toBeLessThanOrEqual(line.moments[2].at);
  }
});
it("two on the same day are one moment; today may be before the first or after the last", () => {
  expect(at("2027-01-01", "2027-01-05", "2027-01-05")!.moments).toMatchObject([{ labels: ["L0", "L1"] }]);
  expect(at("2027-01-01", "2027-01-05", "2027-01-11")!).toMatchObject({ today: 0, moments: [{ at: 40 }, { at: 100 }] });
  expect(at("2027-01-11", "2027-01-01", "2027-01-06")!).toMatchObject({ today: 100, moments: [{ at: 0 }, { at: 50 }] });
});
it("one date alone, the same day as today, and none", () => {
  expect(at("2027-01-01", null, "2027-01-09")!).toMatchObject({ today: 0, moments: [{ at: 100 }] });
  expect(at("2027-01-01", "2027-01-01")!).toMatchObject({ today: 0, moments: [{ at: 0 }] }); expect(at("2027-01-01", null, null)).toBeNull();
});
