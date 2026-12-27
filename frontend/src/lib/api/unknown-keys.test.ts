import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { decodeAnswer, readAnswer } from "./unknown-keys";

const person = z.object({ id: z.string(), place: z.object({ city: z.string() }).strict().nullable() }).strict();
const list = z.object({ items: z.array(person), total: z.number() }).strict();
const read = (value: unknown, unknownKeys: "ignore" | "refuse" = "ignore", url = "http://api/v2/people") => decodeAnswer(answer => list.parse(answer), value, unknownKeys, url);
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => warn.mockRestore());

it("takes out what the page does not know, however deep, and leaves the answer as it came", () => {
  const answer = { items: [{ id: "a", place: { city: "Monterrey", postal_code: "64000" }, badge: 1 }, { id: "b", place: null }], total: 2, next: null };
  const before = structuredClone(answer);
  expect(read(answer)).toEqual({ items: [{ id: "a", place: { city: "Monterrey" } }, { id: "b", place: null }], total: 2 });
  expect(answer).toEqual(before);
});

it("says what it took out by its name, never its value, without ids and only once", () => {
  const answer = { items: [{ id: "a", place: null, secret: "ana@example.test" }, { id: "b", place: null, secret: "x" }], total: 2 };
  const url = "http://api/v2/jobs/01a2b201-0398-71e4-8142-480d6b4b6cdd/board?email=ana@example.test";
  read(answer, "ignore", url); read(answer, "ignore", url);
  expect(warn.mock.calls).toEqual([["api_unknown_key", "/v2/jobs/:id/board", "items.*.secret"]]);
});

it("refuses it where the page saves by replacing what it read", () => {
  expect(() => read({ items: [], total: 0, next: null }, "refuse")).toThrow();
  expect(warn).not.toHaveBeenCalled();
});

it.each([
  ["a value of another type", { items: [], total: "2" }], ["something missing", { items: [] }], ["an unknown key and something wrong", { items: [], total: "2", next: null }], ["no answer", null],
])("never guesses: refuses %s", (_, answer) => expect(() => read(answer)).toThrow());

it("does not turn one variant of a union into another", () => {
  const change = z.union([z.object({ field: z.string() }).strict(), z.object({ field: z.string(), reset: z.literal(true) }).strict()]);
  const of = (value: unknown) => readAnswer(change, value, "ignore", "http://api/v2/changes");
  expect(of({ field: "phone", reset: true })).toEqual({ success: true, data: { field: "phone", reset: true } });
  expect(of({ field: "phone", reset: true, by: "Ana" })).toEqual({ success: true, data: { field: "phone", reset: true } });
  expect(of({ field: "phone", by: "Ana" })).toEqual({ success: true, data: { field: "phone" } });
  expect(of({ field: 1, by: "Ana" })).toEqual({ success: false });
});

it("with many of them takes all out at once", () => {
  const many = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`new_${index}`, index]));
  expect(read({ items: [{ id: "a", place: null, ...many }], total: 1 })).toEqual({ items: [{ id: "a", place: null }], total: 1 });
});
