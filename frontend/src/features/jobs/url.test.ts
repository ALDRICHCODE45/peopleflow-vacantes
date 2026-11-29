import { describe, expect, it } from "vitest";
import { CONTRACT_TYPES, PROFESSIONAL_AREAS, WORK_MODES, WORK_SCHEDULES } from "./drafts/scalars";
import { buildFilterCommitUrl, buildJobsUrl, isCanonicalJobsQuery, parseJobsQuery } from "./url";

const filters = { q: "Go", state: "09", work_mode: "hybrid", work_schedule: "full_time", contract_type: "indefinite", professional_area: "technology_systems" };
const raw = new URLSearchParams(filters).toString();
const valueOf = (url: string, key: string) => new URLSearchParams(url.split("?")[1]).get(key);

describe("canonical v2 public query", () => {
  it("serializes exactly six filters in fixed order, then the page state", () => {
    expect(buildJobsUrl({ ...filters, pagina: "2", por_pagina: "50" })).toBe(`/vacantes?${raw}&pagina=2&por_pagina=50`);
    expect(buildJobsUrl({})).toBe("/vacantes");
  });
  it("omits unknown, obsolete, invalid, empty and repeated values", () => {
    expect(parseJobsQuery("foo=bar&seniority=mid&currency=MXN&employment_type=full_time&language=EN&q=&work_mode=remote&contract_type=bad&work_schedule=bad&professional_area=bad")).toEqual({ work_mode: ["remote"] });
    for (const [key, value] of Object.entries(filters)) {
      expect(parseJobsQuery(`${key}=${value}&${key}=${value}`)).toEqual(["state", "work_mode"].includes(key) ? { [key]: [value] } : {});
    }
    expect(parseJobsQuery("cursor=a&cursor=b")).toEqual({});
    expect(parseJobsQuery("pagina=2&pagina=3&por_pagina=10&por_pagina=50")).toEqual({});
  });
  it("accepts only exact catalog values for each enum", () => {
    for (const [key, values] of Object.entries({ work_mode: WORK_MODES, work_schedule: WORK_SCHEDULES, contract_type: CONTRACT_TYPES, professional_area: PROFESSIONAL_AREAS })) {
      for (const value of values) expect(parseJobsQuery(`${key}=${value}`)).toEqual({ [key]: key === "work_mode" ? [value] : value });
      for (const bad of ["UNKNOWN", "null", "Remote", "full-time", ""]) expect(parseJobsQuery(`${key}=${bad}`)).toEqual({});
    }
  });
  it("trims Unicode whitespace on q and ignores legacy location and cursor", () => {
    expect(parseJobsQuery("q=%20Go%20%20web%C2%A0&location=%E3%80%80CDMX%E3%80%80")).toEqual({ q: "Go  web" });
    expect(parseJobsQuery(`${raw}&cursor=${encodeURIComponent("a b+c=d%e/f~gñ")}`)).toEqual(parseJobsQuery(raw));
  });
  it("canonical checking rejects stale links before any request, independent of key order", () => {
    expect(isCanonicalJobsQuery(raw)).toBe(true);
    expect(isCanonicalJobsQuery("work_mode=hybrid&q=Go")).toBe(true);
    for (const text of ["currency=MXN", "language=EN", "employment_type=full_time", "limit=51", "q=%20Go", "q=a&q=b", "contract_type=contract"]) expect(isCanonicalJobsQuery(text)).toBe(false);
  });
  it("resets the page (keeping por_pagina) on every filter add/change/clear and preserves all other filters", () => {
    const values = { q: "React", state: "19", work_mode: "remote", work_schedule: "part_time", contract_type: "project", professional_area: "engineering" };
    for (const [key, newValue] of Object.entries(values)) {
      const changed = buildFilterCommitUrl(`/vacantes?${raw}&pagina=3&por_pagina=10`, { [key]: newValue });
      const cleared = buildFilterCommitUrl(`/vacantes?${raw}&pagina=3&por_pagina=10`, { [key]: "" });
      expect(valueOf(changed, "pagina")).toBeNull();
      expect(valueOf(changed, "por_pagina")).toBe("10");
      expect(valueOf(cleared, key)).toBeNull();
      expect(valueOf(changed, key)).toBe(newValue);
      for (const [other, value] of Object.entries(filters)) if (other !== key) {
        expect(valueOf(changed, other)).toBe(value);
        expect(valueOf(cleared, other)).toBe(value);
      }
      expect(buildFilterCommitUrl(cleared, { [key]: newValue })).toBe(changed);
    }
  });
});

describe("modality is single choice", () => {
  it("canonicalizes several work_mode values to the first in canonical order (onsite, remote, hybrid)", () => {
    expect(parseJobsQuery("work_mode=hybrid&work_mode=remote")).toEqual({ work_mode: ["remote"] });
    expect(parseJobsQuery("work_mode=hybrid&work_mode=onsite&work_mode=remote")).toEqual({ work_mode: ["onsite"] });
    expect(parseJobsQuery("work_mode=bad&work_mode=hybrid")).toEqual({ work_mode: ["hybrid"] });
    expect(buildJobsUrl({ q: "Go", work_mode: ["hybrid", "remote"] })).toBe("/vacantes?q=Go&work_mode=remote");
  });
  it("marks a multi-modality link as non-canonical so the page redirects it", () => {
    expect(isCanonicalJobsQuery("work_mode=remote&work_mode=hybrid")).toBe(false);
    expect(isCanonicalJobsQuery("work_mode=remote")).toBe(true);
  });
  it("a modality change replaces the previous one, resets the page and keeps por_pagina", () => {
    expect(buildFilterCommitUrl("/vacantes?work_mode=onsite&pagina=3&por_pagina=10", { work_mode: "hybrid" })).toBe("/vacantes?work_mode=hybrid&por_pagina=10");
    expect(buildFilterCommitUrl("/vacantes?work_mode=onsite&pagina=3&por_pagina=10", { work_mode: [] })).toBe("/vacantes?por_pagina=10");
  });
});

describe("public salary filter in the URL", () => {
  const units = "salary_currency=MXN&salary_period=monthly&salary_basis=gross";
  it("serializes amounts then currency, period and basis after the six filters and before the page", () => {
    expect(buildJobsUrl({ q: "Go", professional_area: "engineering", salary_min: "30000", salary_max: "40000", salary_currency: "USD", salary_period: "yearly", salary_basis: "net", pagina: "2" }))
      .toBe("/vacantes?q=Go&professional_area=engineering&salary_min=30000&salary_max=40000&salary_currency=USD&salary_period=yearly&salary_basis=net&pagina=2");
  });
  it("accepts one end alone in either direction", () => {
    expect(parseJobsQuery(`salary_min=30000&${units}`)).toEqual({ salary_min: "30000", salary_currency: "MXN", salary_period: "monthly", salary_basis: "gross" });
    expect(parseJobsQuery(`salary_max=40000&${units}`)).toEqual({ salary_max: "40000", salary_currency: "MXN", salary_period: "monthly", salary_basis: "gross" });
  });
  it("fills MXN, monthly and gross for an amount without units, and drops units without an amount", () => {
    expect(buildJobsUrl({ salary_min: "30000" })).toBe(`/vacantes?salary_min=30000&${units}`);
    expect(buildJobsUrl({ salary_min: "30000", salary_currency: "bad", salary_period: "daily", salary_basis: "x" })).toBe(`/vacantes?salary_min=30000&${units}`);
    expect(parseJobsQuery("salary_currency=USD&salary_period=yearly&salary_basis=net")).toEqual({});
    expect(isCanonicalJobsQuery("salary_min=30000")).toBe(false);
    expect(isCanonicalJobsQuery(`salary_min=30000&${units}`)).toBe(true);
  });
  it("accepts every currency, period and basis of the compensation catalog", () => {
    for (const currency of ["MXN", "USD"]) for (const period of ["hourly", "weekly", "semimonthly", "monthly", "yearly"]) for (const basis of ["gross", "net"]) {
      expect(parseJobsQuery(`salary_min=1&salary_currency=${currency}&salary_period=${period}&salary_basis=${basis}`)).toEqual({ salary_min: "1", salary_currency: currency, salary_period: period, salary_basis: basis });
    }
  });
  it("keeps decimal amounts on the money pattern and drops malformed ones", () => {
    expect(parseJobsQuery(`salary_min=0&salary_max=999999999999.99&${units}`)).toMatchObject({ salary_min: "0", salary_max: "999999999999.99" });
    expect(parseJobsQuery(`salary_min=30000.5&${units}`)).toMatchObject({ salary_min: "30000.5" });
    for (const bad of ["-1", "1e5", "30,000", " 30000", "030000", "1.234", "1000000000000", "", "abc"]) {
      expect(parseJobsQuery(`salary_min=${encodeURIComponent(bad)}&${units}`)).toEqual({});
    }
    expect(parseJobsQuery(`salary_min=1&salary_min=2&${units}`)).toEqual({});
  });
  it("drops the whole salary filter when the minimum exceeds the maximum, keeping equal bounds", () => {
    expect(parseJobsQuery(`q=Go&salary_min=40000&salary_max=30000&${units}`)).toEqual({ q: "Go" });
    expect(parseJobsQuery(`salary_min=40000&salary_max=40000.00&${units}`)).toMatchObject({ salary_min: "40000", salary_max: "40000.00" });
  });
  it("resets the page when the salary filter changes or clears, preserving other filters", () => {
    const current = `/vacantes?q=Go&salary_min=30000&${units}&pagina=3`;
    expect(buildFilterCommitUrl(current, { salary_min: "35000" })).toBe(`/vacantes?q=Go&salary_min=35000&${units}`);
    expect(buildFilterCommitUrl(current, { salary_min: "", salary_max: "" })).toBe("/vacantes?q=Go");
  });
  it("keeps sort in the URL only when it is not the default, and falls back to recent when invalid", () => {
    expect(buildJobsUrl({ q: "Go", sort: "salary_desc", pagina: "2" })).toBe("/vacantes?q=Go&sort=salary_desc&pagina=2");
    expect(buildJobsUrl({ sort: "recent" })).toBe("/vacantes");
    expect(parseJobsQuery("sort=salary_asc")).toEqual({ sort: "salary_asc" });
    for (const bad of ["recent", "SALARY_DESC", "price", ""]) expect(parseJobsQuery(`sort=${bad}`)).toEqual({});
    expect(parseJobsQuery("sort=salary_asc&sort=salary_desc")).toEqual({});
    expect(isCanonicalJobsQuery("sort=salary_desc")).toBe(true);
    for (const text of ["sort=recent", "sort=price", "sort="]) expect(isCanonicalJobsQuery(text)).toBe(false);
  });
  it("resets the page when the sort changes and preserves the filters", () => {
    const current = "/vacantes?q=Go&work_mode=remote&sort=salary_desc&pagina=3";
    expect(buildFilterCommitUrl(current, { sort: "salary_asc" })).toBe("/vacantes?q=Go&work_mode=remote&sort=salary_asc");
    expect(buildFilterCommitUrl(current, { sort: "recent" })).toBe("/vacantes?q=Go&work_mode=remote");
  });
});
