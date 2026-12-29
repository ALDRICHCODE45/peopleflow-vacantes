import { describe, expect, it } from "vitest";
import { plainDay } from "./dates";
import { path, vacancy } from "./testing";
import { firstStop, homeSchema, inOrder, targetText, unnamedWords, vacancyDetailSchema, vacancyLine } from "./vacancies";

const TODAY = "2026-12-28";

describe("how a vacancy is told", () => {
  it("counts what is covered and never says «desde» about somebody hired", () => {
    const line = (over: Parameters<typeof vacancy>[0]) => vacancyLine(vacancy({ since: "2026-12-08", ...over }), TODAY);
    expect(line({})).toBe("1 plaza, desde el 8 de diciembre");
    expect(line({ openings: 6, hired: null })).toBe("6 plazas, desde el 8 de diciembre");
    expect(line({ openings: 6, hired: 4 })).toBe("4 de 6 plazas cubiertas. Empezamos el 8 de diciembre");
    expect(line({ hired: 1 })).toBe("Plaza cubierta. Empezamos el 8 de diciembre");
    expect(line({ openings: 2, hired: 3 })).toBe("Las 2 plazas cubiertas. Empezamos el 8 de diciembre");
  });
  it("says the goal only while somebody is missing", () => {
    const target = (over: Parameters<typeof vacancy>[0]) => targetText(vacancy({ target_date: "2027-01-22", ...over }), TODAY);
    expect(target({})).toBe("La meta es cubrirla antes del 22 de enero");
    expect(target({ openings: 3, target_date: "2026-12-20" })).toBe("La meta era cubrirlas antes del 20 de diciembre");
    expect(target({ hired: 1 })).toBeNull();
    expect(target({ target_date: null })).toBeNull();
  });
  it("adds the year only when the date is far", () => {
    expect(plainDay("2027-01-22", TODAY)).toBe("22 de enero");
    expect(plainDay("2025-11-02", TODAY)).toBe("2 de noviembre de 2025");
  });
  it("puts first what involves them, and last what shows nothing", () => {
    const list = [vacancy({ id: "1", path: path() }), vacancy({ id: "2", path: null }), vacancy({ id: "3", path: path({ advancing: 1 }) }), vacancy({ id: "4", path: path({ with_you: 2 }) }), vacancy({ id: "5", path: path({ searching: 9 }) })];
    expect(inOrder(list).map(entry => entry.id)).toEqual(["4", "3", "1", "5", "2"]);
    expect(list[0].id).toBe("1");
  });
  it("opens where something waits for them, then the closest to the end", () => {
    expect(firstStop(path({ searching: 5, with_you: 1, hired: 1 }))).toBe("with_you");
    expect(firstStop(path({ searching: 5, reviewing: 2, hired: 1 }))).toBe("reviewing");
    expect(firstStop(path({ hired: 1 }))).toBe("hired");
    expect(firstStop(path())).toBe("searching");
  });
  it("says of somebody without their data only what there is", () => {
    expect(unnamedWords({ title: "Jefe de turno", years: "8-10", skills: ["WMS", "SAP"] })).toEqual({ title: "Jefe de turno", detail: "8 a 10 años. WMS, SAP" });
    expect(unnamedWords({ title: null, years: "0-1", skills: [] })).toEqual({ title: "Menos de 1 año de experiencia", detail: "" });
    expect(unnamedWords({ title: null, years: null, skills: ["Excel"] })).toEqual({ title: "Excel", detail: "" });
    expect(unnamedWords({ title: null, years: "otro", skills: [] })).toBeNull();
  });
});

describe("the answers of the API", () => {
  const { path: counts, ...bare } = vacancy({ id: "11111111-1111-4111-8111-111111111111" });
  it("reads what is off as null", () => {
    expect(vacancyDetailSchema.parse({ ...bare, path: null, hired: null, stops: null, times: null, agreements: null, documents: null })).toMatchObject({ path: null, stops: null, times: null });
    expect(homeSchema.parse({ waiting: { people: 0, batches: [], agreements: 0 }, vacancies: [{ ...bare, path: counts }], covered: [] }).vacancies).toHaveLength(1);
  });
  it("refuses a count that is not one", () => {
    expect(vacancyDetailSchema.safeParse({ ...bare, path: { ...counts, hired: -1 }, stops: null, times: null }).success).toBe(false);
  });
});
