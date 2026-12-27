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

const card = z.object({
  id: z.string(), state: z.enum(["active", "discarded"]), profile: z.object({ level: z.enum(["junior", "senior"]).nullable(), skills: z.array(z.string()) }).strict(), unreadable: z.array(z.string()).optional(),
}).strict();
const cards = z.object({ total: z.number(), items: z.array(card), unreadable_items: z.number().optional() }).strict();
const readable = { list: "items", item: { "profile.level": null, "profile.skills": [] } } as const;
const of = (value: unknown) => decodeAnswer(answer => cards.parse(answer), value, "ignore", "http://api/v2/cards", readable);
const good = { id: "a", state: "active", profile: { level: "junior", skills: ["Go"] } };

it("shows somebody without the detail that cannot be read, and says which one", () => {
  expect(of({ total: 2, items: [good, { id: "b", state: "active", profile: { level: "wizard", skills: ["Go", 7] } }] })).toEqual({
    total: 2, items: [good, { id: "b", state: "active", profile: { level: null, skills: [] }, unreadable: ["profile.level", "profile.skills"] }],
  });
  expect(warn).toHaveBeenCalledWith("api_unreadable_value", "/v2/cards", "items.*.profile.level");
  expect(JSON.stringify(warn.mock.calls)).not.toContain("wizard");
});

it("never guesses what changes a meaning: whoever cannot be read is counted, not shown as something else", () => {
  expect(of({ total: 3, items: [good, { ...good, id: "b", state: "frozen" }, { ...good, id: "c", state: undefined }] })).toEqual({ total: 3, items: [good], unreadable_items: 2 });
});

it("copes with everything at once", () => {
  expect(of({ total: 3, next: "x", items: [{ ...good, badge: 1 }, { ...good, id: "b", profile: { level: "wizard", skills: [], extra: true } }, null] }))
    .toEqual({ total: 3, items: [good, { ...good, id: "b", profile: { level: null, skills: [] }, unreadable: ["profile.level"] }], unreadable_items: 1 });
});

it.each([["what is outside the list", { total: "3", items: [good] }], ["a list that is not one", { total: 3, items: "none" }]])("still refuses %s", (_, answer) => expect(() => of(answer)).toThrow());

it("does the same with one alone, and refuses it when what is wrong matters", () => {
  const one = (value: unknown) => decodeAnswer(answer => card.parse(answer), value, "ignore", "http://api/v2/card", { shown: readable.item });
  expect(one({ ...good, profile: { level: 3, skills: [] } })).toEqual({ ...good, profile: { level: null, skills: [] }, unreadable: ["profile.level"] });
  expect(() => one({ ...good, state: "frozen" })).toThrow();
});

it("reads one with a list inside: its own fields and its items, each in its place", () => {
  const person = z.object({ level: z.enum(["junior"]).nullable(), jobs: z.array(card), unreadable: z.array(z.string()).optional(), unreadable_items: z.number().optional() }).strict();
  expect(decodeAnswer(answer => person.parse(answer), { level: "wizard", jobs: [good, { ...good, state: "frozen" }] }, "ignore", "http://api/v2/person", { shown: { level: null }, list: "jobs" }))
    .toEqual({ level: null, jobs: [good], unreadable: ["level"], unreadable_items: 1 });
});
