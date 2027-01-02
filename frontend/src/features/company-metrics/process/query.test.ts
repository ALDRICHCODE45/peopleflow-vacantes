import { describe, expect, it } from "vitest";
import { parsePeople, parseProcess, peopleHref, peopleQuery, processHref, processQuery } from "./query";
import { keyOf, TEMPLATE, VACANCY } from "./testing";

const TODAY = "2027-01-01";
const at = (query: string) => new URLSearchParams(query);

describe("the address of the report", () => {
  it("keeps what was chosen, and nothing that is not valid", () => {
    const query = `from=2026-10-04&to=2027-01-01&template=${TEMPLATE}&vacancy_id=${VACANCY}&view=table&column=${keyOf(2)}`;
    expect(processHref(parseProcess(at(query)))).toBe(`/empresa/metricas/proceso?${query}`);
    expect(parseProcess(at("template=otra&vacancy_id=1&view=x&column=<script>&from=ayer"))).toEqual({});
    expect(processHref()).toBe("/empresa/metricas/proceso");
  });
  it("asks the API for one process, for those without a template, or for all of them", () => {
    expect(processQuery({ template: "none" }, TODAY).toString()).toBe("from=2026-10-04&to=2027-01-01&template=none");
    expect(processQuery({ template: "all" }, TODAY).has("template")).toBe(false);
  });
});

describe("the address of the people", () => {
  it("needs a column", () => expect(parsePeople(at("what=left"))).toBeNull());
  it("asks for them without what only the screen uses, and keeps the report to go back to it", () => {
    const query = `template=all&view=table&column=${keyOf(2)}&what=over_limit&sort=business_days&order=desc`;
    const state = parsePeople(at(`${query}&cursor=x`))!;
    expect(peopleQuery(state, TODAY).toString()).toBe(`from=2026-10-04&to=2027-01-01&column=${keyOf(2)}&what=over_limit&sort=business_days&order=desc`);
    expect(peopleHref(state)).toBe(`/empresa/metricas/proceso/personas?${query}`);
    expect(processHref(state)).toBe(`/empresa/metricas/proceso?template=all&view=table&column=${keyOf(2)}`);
  });
});
