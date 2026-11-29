import { describe, expect, it } from "vitest";
import { buildFilterCommitUrl, buildJobsApiSearch, buildJobsFilterApiSearch, buildJobsUrl, isCanonicalJobsQuery, parseJobsQuery } from "./url";
import {
  isInvalidJobsPage, JOBS_PAGE_SIZE, JOBS_PAGE_SIZES, jobsFirstPageQuery, jobsLastPage, jobsPageItems, jobsPageNumber,
  jobsPageSize, jobsPageUrl, jobsPagination, jobsPastEndUrl, jobsPerPageUrl,
} from "./pagination";

const parse = (url: string) => parseJobsQuery(url.split("?")[1] ?? "");
/** Compact rendering of the page items for the table tests: «…» marks a gap. */
const render = (current: number, count: number) => jobsPageItems(current, count).map(item => item === "gap" ? "…" : String(item)).join(" ");

describe("page numbers («más números»: two at each end, two around the current page)", () => {
  it.each([
    // 1 page; 7 pages: the middle shows them all, the ends hide a two-page gap
    [1, 1, "1"],
    [1, 7, "1 2 3 … 6 7"],
    [3, 7, "1 2 3 4 5 6 7"],
    [4, 7, "1 2 3 4 5 6 7"],
    [7, 7, "1 2 … 5 6 7"],
    // 12 pages: start, middle, end
    [1, 12, "1 2 3 … 11 12"],
    [3, 12, "1 2 3 4 5 … 11 12"],
    [5, 12, "1 2 3 4 5 6 7 … 11 12"],
    [6, 12, "1 2 3 4 5 6 7 8 … 11 12"],
    [7, 12, "1 2 … 5 6 7 8 9 10 11 12"],
    [12, 12, "1 2 … 10 11 12"],
    // 50 pages: start, middle, end
    [1, 50, "1 2 3 … 49 50"],
    [2, 50, "1 2 3 4 … 49 50"],
    [25, 50, "1 2 … 23 24 25 26 27 … 49 50"],
    [48, 50, "1 2 … 46 47 48 49 50"],
    [50, 50, "1 2 … 48 49 50"],
  ])("current %i of %i → %s", (current, count, expected) => {
    expect(render(current, count)).toBe(expected);
  });
  it("a gap of exactly one page shows that page instead of «…»", () => {
    // 2 → 4 would hide only page 3; 8 → 10 would hide only page 9.
    expect(render(6, 11)).toBe("1 2 3 4 5 6 7 8 9 10 11");
    expect(jobsPageItems(6, 11)).not.toContain("gap");
    expect(render(5, 13)).toBe("1 2 3 4 5 6 7 … 12 13");
  });
  it("never lists a page outside 1..count, and treats count < 1 as one page", () => {
    expect(render(1, 0)).toBe("1");
    expect(render(3, 2)).toBe("1 2");
  });
});

describe("page state in the public URL", () => {
  it("pagina (omitted on page 1) and por_pagina (omitted for the default 20) round-trip in that order", () => {
    expect(JOBS_PAGE_SIZE).toBe(20);
    expect(JOBS_PAGE_SIZES).toEqual([10, 20, 50]);
    const url = "/vacantes?q=Go&sort=salary_desc&pagina=4&por_pagina=10";
    expect(isCanonicalJobsQuery(url.split("?")[1])).toBe(true);
    expect(parse(url)).toEqual({ q: "Go", sort: "salary_desc", pagina: "4", por_pagina: "10" });
    expect(buildJobsUrl(parse(url))).toBe(url);
    expect(jobsPageNumber(parse(url))).toBe(4);
    expect(jobsPageSize(parse(url))).toBe(10);
    expect(jobsPageNumber({})).toBe(1);
    expect(jobsPageSize({})).toBe(20);
    expect(buildJobsUrl({ q: "Go", pagina: "1", por_pagina: "20" })).toBe("/vacantes?q=Go");
  });
  it("invalid values canonicalize away", () => {
    for (const bad of ["1", "0", "-3", "2.5", "x", "", "00003", "3e2"]) expect(buildJobsUrl(parseJobsQuery(`q=Go&pagina=${encodeURIComponent(bad)}`))).toBe("/vacantes?q=Go");
    for (const bad of ["20", "15", "100", "0", "x", "", "010"]) expect(buildJobsUrl(parseJobsQuery(`q=Go&por_pagina=${bad}`))).toBe("/vacantes?q=Go");
    expect(isCanonicalJobsQuery("pagina=1")).toBe(false);
    expect(isCanonicalJobsQuery("por_pagina=20")).toBe(false);
    expect(isCanonicalJobsQuery("pagina=2&pagina=3")).toBe(false);
  });
  it("clamps pagina to ceil(1000 / por_pagina)", () => {
    expect(buildJobsUrl(parseJobsQuery("pagina=51"))).toBe("/vacantes?pagina=50");
    expect(buildJobsUrl(parseJobsQuery("pagina=999999"))).toBe("/vacantes?pagina=50");
    expect(buildJobsUrl(parseJobsQuery("pagina=101&por_pagina=10"))).toBe("/vacantes?pagina=100&por_pagina=10");
    expect(buildJobsUrl(parseJobsQuery("pagina=21&por_pagina=50"))).toBe("/vacantes?pagina=20&por_pagina=50");
    expect(isCanonicalJobsQuery("pagina=50")).toBe(true);
    expect(isCanonicalJobsQuery("pagina=51")).toBe(false);
  });
  it("old cursor links (cursor, previo) canonicalize to page 1 of the same search", () => {
    expect(isCanonicalJobsQuery("q=Go&cursor=c2")).toBe(false);
    expect(buildJobsUrl(parseJobsQuery("q=Go&cursor=c2"))).toBe("/vacantes?q=Go");
    expect(buildJobsUrl(parseJobsQuery("q=Go&work_mode=remote&pagina=4&previo=c2&previo=c3&cursor=c4"))).toBe("/vacantes?q=Go&work_mode=remote");
    expect(buildJobsUrl(parseJobsQuery("q=Go&pagina=3&previo=c2&por_pagina=50"))).toBe("/vacantes?q=Go&por_pagina=50");
  });
  it("the list read sends page and limit (limit only when not the default), never cursor", () => {
    expect(buildJobsApiSearch({ q: "Go", pagina: "3", por_pagina: "50" })).toBe("?q=Go&page=3&limit=50");
    expect(buildJobsApiSearch({ q: "Go", pagina: "3" })).toBe("?q=Go&page=3");
    expect(buildJobsApiSearch({ por_pagina: "10" })).toBe("?limit=10");
    expect(buildJobsApiSearch({ q: "Go", cursor: "c3" } as never)).toBe("?q=Go");
    expect(buildJobsApiSearch({})).toBe("");
  });
  it("the filter-only search (related jobs) never carries page or limit", () => {
    expect(buildJobsFilterApiSearch({ professional_area: "engineering", pagina: "3", por_pagina: "50" })).toBe("?professional_area=engineering");
  });
  it("filter, search and sort changes reset to page 1 and keep por_pagina", () => {
    const current = "/vacantes?q=Go&pagina=4&por_pagina=50";
    expect(buildFilterCommitUrl(current, { q: "React" })).toBe("/vacantes?q=React&por_pagina=50");
    expect(buildFilterCommitUrl(current, { work_mode: "remote" })).toBe("/vacantes?q=Go&work_mode=remote&por_pagina=50");
    expect(buildFilterCommitUrl(current, { sort: "salary_asc" })).toBe("/vacantes?q=Go&sort=salary_asc&por_pagina=50");
  });
  it("page links keep filters and per-page; a per-page change resets to page 1", () => {
    const query = parse("/vacantes?q=Go&pagina=4&por_pagina=10");
    expect(jobsPageUrl(query, 1)).toBe("/vacantes?q=Go&por_pagina=10");
    expect(jobsPageUrl(query, 7)).toBe("/vacantes?q=Go&pagina=7&por_pagina=10");
    expect(jobsPerPageUrl(query, 50)).toBe("/vacantes?q=Go&por_pagina=50");
    expect(jobsPerPageUrl(query, 20)).toBe("/vacantes?q=Go");
    expect(buildJobsUrl(jobsFirstPageQuery(query))).toBe("/vacantes?q=Go");
  });
});

describe("pagination view", () => {
  const items = (count: number) => count;
  it("range, page label and the four directions in the middle of the list", () => {
    const view = jobsPagination({ query: parse("/vacantes?q=Go&pagina=3"), itemCount: items(20), nextCursor: "n", total: { count: 137, capped: false } });
    expect(view).toMatchObject({
      page: 3, pageCount: 7, pageSize: 20,
      pageLabel: "Página 3 de 7",
      rangeLabel: "Mostrando 41–60 de 137 vacantes",
      firstHref: "/vacantes?q=Go",
      previousHref: "/vacantes?q=Go&pagina=2",
      nextHref: "/vacantes?q=Go&pagina=4",
      lastHref: "/vacantes?q=Go&pagina=7",
    });
    expect(view.items).toEqual([
      { page: 1, href: "/vacantes?q=Go", current: false },
      { page: 2, href: "/vacantes?q=Go&pagina=2", current: false },
      { page: 3, href: "/vacantes?q=Go&pagina=3", current: true },
      { page: 4, href: "/vacantes?q=Go&pagina=4", current: false },
      { page: 5, href: "/vacantes?q=Go&pagina=5", current: false },
      { page: 6, href: "/vacantes?q=Go&pagina=6", current: false },
      { page: 7, href: "/vacantes?q=Go&pagina=7", current: false },
    ]);
  });
  it("first and last pages disable the directions that do not apply", () => {
    const first = jobsPagination({ query: {}, itemCount: 20, nextCursor: "n", total: { count: 76, capped: false } });
    expect(first).toMatchObject({ firstHref: null, previousHref: null, nextHref: "/vacantes?pagina=2", lastHref: "/vacantes?pagina=4", rangeLabel: "Mostrando 1–20 de 76 vacantes" });
    const last = jobsPagination({ query: parse("/vacantes?pagina=4"), itemCount: 16, nextCursor: null, total: { count: 76, capped: false } });
    expect(last).toMatchObject({ firstHref: "/vacantes", previousHref: "/vacantes?pagina=3", nextHref: null, lastHref: null, rangeLabel: "Mostrando 61–76 de 76 vacantes" });
  });
  it("a single page: «Página 1 de 1», every direction disabled, singular noun", () => {
    expect(jobsPagination({ query: {}, itemCount: 1, nextCursor: null, total: { count: 1, capped: false } }))
      .toMatchObject({ pageCount: 1, pageLabel: "Página 1 de 1", rangeLabel: "Mostrando 1–1 de 1 vacante", firstHref: null, previousHref: null, nextHref: null, lastHref: null, items: [{ page: 1, href: "/vacantes", current: true }] });
  });
  it("uses por_pagina for the range and the page count", () => {
    expect(jobsPagination({ query: parse("/vacantes?pagina=2&por_pagina=50"), itemCount: 26, nextCursor: null, total: { count: 76, capped: false } }))
      .toMatchObject({ pageSize: 50, pageCount: 2, rangeLabel: "Mostrando 51–76 de 76 vacantes", nextHref: null, previousHref: "/vacantes?por_pagina=50" });
  });
  it("formats N in es-MX and a capped total reads «1,000+» with the last page at ceil(1000 / limit)", () => {
    const view = jobsPagination({ query: {}, itemCount: 20, nextCursor: "n", total: { count: 1000, capped: true } });
    expect(view.rangeLabel).toBe("Mostrando 1–20 de 1,000+ vacantes");
    expect(view.pageCount).toBe(50);
    expect(view.pageLabel).toBe("Página 1 de 50+");
    expect(view.lastHref).toBe("/vacantes?pagina=50");
    expect(jobsPagination({ query: parse("/vacantes?por_pagina=10"), itemCount: 10, nextCursor: "n", total: { count: 1000, capped: true } }).pageCount).toBe(100);
  });
  it("without a total: no range, pages known so far (a next cursor adds one), no last page", () => {
    const view = jobsPagination({ query: parse("/vacantes?pagina=2"), itemCount: 20, nextCursor: "n" });
    expect(view).toMatchObject({ pageCount: 3, pageLabel: "Página 2 de 3", rangeLabel: null, nextHref: "/vacantes?pagina=3", lastHref: null });
    expect(jobsPagination({ query: {}, itemCount: 5, nextCursor: null })).toMatchObject({ pageCount: 1, nextHref: null });
  });
  it("never claims fewer pages than the current one", () => {
    expect(jobsPagination({ query: parse("/vacantes?pagina=9"), itemCount: 3, nextCursor: null, total: { count: 40, capped: false } }).pageLabel).toBe("Página 9 de 9");
  });
});

describe("edge cases", () => {
  const status400 = (code: string) => ({ ok: false as const, error: { kind: "status" as const, status: 400, retryable: false }, envelope: { code } });
  it("a 400 that is not invalid_filter on a read with page or limit is an invalid page", () => {
    expect(isInvalidJobsPage(status400("invalid_request"), { pagina: "3" })).toBe(true);
    expect(isInvalidJobsPage(status400("invalid_request"), { por_pagina: "50" })).toBe(true);
    expect(isInvalidJobsPage(status400("invalid_cursor"), { pagina: "3" })).toBe(true);
    expect(isInvalidJobsPage(status400("invalid_filter"), { pagina: "3" })).toBe(false);
    expect(isInvalidJobsPage(status400("invalid_request"), { q: "Go" })).toBe(false);
    expect(isInvalidJobsPage({ ok: false, error: { kind: "status", status: 503 } }, { pagina: "3" })).toBe(false);
    expect(isInvalidJobsPage({ ok: true }, { pagina: "3" })).toBe(false);
  });
  it("last real page: ceil(count / limit), at least 1, at most ceil(1000 / limit)", () => {
    expect(jobsLastPage({ count: 76, capped: false }, 20)).toBe(4);
    expect(jobsLastPage({ count: 0, capped: false }, 20)).toBe(1);
    expect(jobsLastPage({ count: 1000, capped: true }, 10)).toBe(100);
    expect(jobsLastPage({ count: 1000, capped: true }, 50)).toBe(20);
  });
  it("a page past the end (items [] with total > 0 on page > 1) points at the last real page", () => {
    const empty = (count: number) => ({ ok: true as const, data: { items: [], next_cursor: null, total: { count, capped: false } } });
    expect(jobsPastEndUrl(empty(76), parse("/vacantes?q=Go&pagina=9&por_pagina=10"))).toBe("/vacantes?q=Go&pagina=8&por_pagina=10");
    expect(jobsPastEndUrl(empty(15), parse("/vacantes?q=Go&pagina=3"))).toBe("/vacantes?q=Go");
    expect(jobsPastEndUrl(empty(0), parse("/vacantes?pagina=3"))).toBeNull();
    expect(jobsPastEndUrl(empty(76), {})).toBeNull();
    expect(jobsPastEndUrl({ ok: true, data: { items: [], next_cursor: null } }, parse("/vacantes?pagina=3"))).toBeNull();
    expect(jobsPastEndUrl({ ok: false, error: { kind: "network" } }, parse("/vacantes?pagina=3"))).toBeNull();
  });
});
