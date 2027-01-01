import { expect, it } from "vitest";
import { insertColumn, moveColumn, removeColumn, renameColumn, restoreColumn } from "../edit";
import { direct } from "../testing";
import { processSchema, bodyOf, changesOf, opened, type VacancyProcess } from "./model";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const base = insertColumn(insertColumn(direct, 2, "other")!.definition, 3, "other")!.definition;
const process: VacancyProcess = { version: "v1", can_edit: true, read_only_reason: null, definition: { ...base, substates: ["Oferta", "Contrato"] }, ids: Object.fromEntries(base.columns.map((column, i) => [column.key, uuid(i)])), step_ids: { Oferta: uuid(90), Contrato: uuid(91) }, people: {}, steps_in_use: [] };
const now = opened(process), [one, two] = now.columns.filter(column => column.purpose);

it("sends which column each one is, and nothing that the API does not know", () => {
  const body = bodyOf(process, now);
  expect(body.ids).toEqual(process.ids); expect(body.definition).toEqual(process.definition); expect((body.definition as typeof now).columns.some(column => "id" in column)).toBe(false);
  expect(changesOf(now, now)).toBe(0);
});
it("one that takes the key of another that went away is a new column, and bringing the old one back is the old one", () => {
  const without = removeColumn(now, one.key).definition, again = insertColumn(without, 1, "other")!;
  expect(again.key).toBe(one.key); expect(bodyOf(process, again.definition).ids).not.toHaveProperty(one.key); expect(bodyOf(process, again.definition).ids[two.key]).toBe(two.id); expect(changesOf(now, again.definition)).toBe(2);
  const back = restoreColumn(without, now, one.key); expect(bodyOf(process, back).ids[one.key]).toBe(one.id); expect(changesOf(now, back)).toBe(0);
});
it("two that change places are still themselves, and it is one change", () => {
  const swapped = moveColumn(now, one.key, 3);
  expect(swapped.columns.map(column => column.key)).not.toEqual(now.columns.map(column => column.key)); expect(bodyOf(process, swapped).ids).toEqual(process.ids); expect(changesOf(now, swapped)).toBe(1);
  expect(changesOf(now, renameColumn(swapped, two.key, "Otra"))).toBe(2);
});
it("a step keeps who it is when its name changes, one that is new has no id, and one that goes away takes its own", () => {
  const ids = (substates: string[]) => bodyOf(process, { ...now, substates }).step_ids;
  expect(ids(["Oferta final", "Contrato"])).toEqual({ "Oferta final": uuid(90), Contrato: uuid(91) }); expect(ids(["Contrato", "Oferta"])).toEqual(process.step_ids);
  expect(ids(["Contrato"])).toEqual({ Contrato: uuid(91) }); expect(ids(["Oferta", "Contrato", "Firma"])).toEqual(process.step_ids); expect(changesOf(now, { ...now, substates: ["Contrato"] })).toBe(1);
});
it("counts each thing of a column, and the delivery only when it was changed by itself", () => {
  const second = now.columns[1], next = { ...now, columns: now.columns.with(1, { ...second, name: "Otra", max_days: 9, checklist: !second.checklist }) };
  expect(changesOf(now, next)).toBe(3);
  const counted = { ...now, delivered_in: one.key }; expect(changesOf(now, counted)).toBe(1); expect(changesOf(counted, removeColumn(counted, one.key).definition)).toBe(1);
});

it("reads the steps by column as those of «En proceso»", () => {
  const read = processSchema.parse({ ...process, definition: base, step_ids: { in_process: { Oferta: uuid(90) }, own_1: { Otro: uuid(91) } }, steps_in_use: { in_process: ["Oferta"] } });
  expect([read.step_ids, read.steps_in_use]).toEqual([{ Oferta: uuid(90) }, ["Oferta"]]);
  expect(processSchema.parse({ ...process, definition: base, step_ids: {}, steps_in_use: {} })).toMatchObject({ step_ids: {}, steps_in_use: [] });
});
