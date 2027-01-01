import { describe, expect, it } from "vitest";
import { riverShape } from "./river-geometry";

const course = { middle: 100, widest: 150, before: 60, after: 40 };

describe("the shape of the river", () => {
  it("is as wide as the people who arrived, and starts and ends outside its columns", () => {
    const river = riverShape([{ at: 200, people: 200 }, { at: 300, people: 100 }], course)!;
    expect(river.path.startsWith("M140,25L200,25C250,25 250,62.5 300,62.5L340,62.5")).toBe(true);
    expect([river.from, river.to]).toEqual([140, 340]);
    expect(river.places).toEqual([0.3, 0.8]);
  });
  it("measures against the column with most people, which may not be the first", () => {
    expect(riverShape([{ at: 0, people: 4 }, { at: 100, people: 8 }], course)!.path.startsWith("M-60,62.5L0,62.5C50,62.5 50,25 100,25")).toBe(true);
  });
  it("is still seen where nobody arrived, and is nothing without columns", () => {
    expect(riverShape([{ at: 0, people: 0 }], course)!.path).toContain("97.5");
    expect(riverShape([], course)).toBeNull();
  });
  it("falls on a phone: the same shape, turned", () => {
    expect(riverShape([{ at: 200, people: 200 }, { at: 300, people: 100 }], { ...course, down: true })!.path.startsWith("M25,140L25,200C25,250 62.5,250 62.5,300")).toBe(true);
  });
});
