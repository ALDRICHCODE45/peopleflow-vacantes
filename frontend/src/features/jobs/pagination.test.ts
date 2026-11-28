import { describe, expect, it } from "vitest";
import { buildFilterCommitUrl, buildJobsApiSearch, buildJobsUrl, isCanonicalJobsQuery, MAX_PREVIOUS_CURSORS, parseJobsQuery } from "./url";
import { isStaleJobsCursor, JOBS_PAGE_SIZE, jobsFirstPageQuery, jobsNextPageUrl, jobsPageNumber, jobsPagination, jobsPreviousPageUrl } from "./pagination";

const parse = (url: string) => parseJobsQuery(url.split("?")[1] ?? "");

describe("page state in the public URL", () => {
  it("keeps the backend default page size the list already used (no limit is sent)", () => {
    expect(JOBS_PAGE_SIZE).toBe(20);
    expect(buildJobsApiSearch({ q: "Go", pagina: "3", previo: ["c2"], cursor: "c3" })).toBe("?q=Go&cursor=c3");
    expect(buildJobsApiSearch({})).toBe("");
  });
  it("round-trips page number, ordered previous cursors and the current cursor", () => {
    const url = "/vacantes?q=Go&sort=salary_desc&pagina=4&previo=c2&previo=c3&cursor=c4";
    expect(isCanonicalJobsQuery(url.split("?")[1])).toBe(true);
    expect(parse(url)).toEqual({ q: "Go", sort: "salary_desc", pagina: "4", previo: ["c2", "c3"], cursor: "c4" });
    expect(buildJobsUrl(parse(url))).toBe(url);
    expect(jobsPageNumber(parse(url))).toBe(4);
  });
  it("page 1 carries no page state; a cursor alone (legacy «Ver más» link) is page 2", () => {
    expect(buildJobsUrl({ q: "Go", pagina: "3", previo: ["x"] })).toBe("/vacantes?q=Go");
    expect(jobsPageNumber({ q: "Go" })).toBe(1);
    expect(isCanonicalJobsQuery("cursor=c2")).toBe(false);
    expect(buildJobsUrl(parseJobsQuery("cursor=c2"))).toBe("/vacantes?pagina=2&cursor=c2");
    for (const bad of ["1", "0", "-3", "2.5", "x", "", "00003"]) expect(buildJobsUrl(parseJobsQuery(`pagina=${bad}&cursor=c`))).toBe("/vacantes?pagina=2&cursor=c");
  });
  it("bounds the URL: keeps only the most recent previous cursors, never more than the page allows", () => {
    expect(MAX_PREVIOUS_CURSORS).toBe(9);
    const many = Array.from({ length: 15 }, (_, index) => `c${index + 2}`);
    const query = parse(buildJobsUrl({ pagina: "20", previo: many, cursor: "c20" }));
    expect(query.previo).toEqual(many.slice(-9));
    // Page 3 can only have one previous cursor (page 2's).
    expect(parse(buildJobsUrl({ pagina: "3", previo: ["a", "b"], cursor: "c" })).previo).toEqual(["b"]);
    expect(parse(buildJobsUrl({ pagina: "2", previo: ["a"], cursor: "c" })).previo).toBeUndefined();
  });
  it("Siguiente pushes the current cursor; Anterior pops it back", () => {
    const page1 = parse("/vacantes?q=Go");
    const page2Url = jobsNextPageUrl(page1, "c2");
    expect(page2Url).toBe("/vacantes?q=Go&pagina=2&cursor=c2");
    const page3Url = jobsNextPageUrl(parse(page2Url), "c3");
    expect(page3Url).toBe("/vacantes?q=Go&pagina=3&previo=c2&cursor=c3");
    const page4Url = jobsNextPageUrl(parse(page3Url), "c4");
    expect(page4Url).toBe("/vacantes?q=Go&pagina=4&previo=c2&previo=c3&cursor=c4");
    expect(jobsPreviousPageUrl(parse(page4Url))).toBe(page3Url);
    expect(jobsPreviousPageUrl(parse(page3Url))).toBe(page2Url);
    expect(jobsPreviousPageUrl(parse(page2Url))).toBe("/vacantes?q=Go");
    expect(jobsPreviousPageUrl(page1)).toBeNull();
  });
  it("beyond the kept window Anterior cannot be rebuilt (null) and the first page stays reachable", () => {
    const deep = parse("/vacantes?pagina=5&cursor=c5");
    expect(jobsPreviousPageUrl(deep)).toBeNull();
    expect(buildJobsUrl(jobsFirstPageQuery(deep))).toBe("/vacantes");
  });
  it("any filter, search or sort change drops the whole page state", () => {
    const current = "/vacantes?q=Go&pagina=4&previo=c2&previo=c3&cursor=c4";
    expect(buildFilterCommitUrl(current, { q: "React" })).toBe("/vacantes?q=React");
    expect(buildFilterCommitUrl(current, { work_mode: "remote" })).toBe("/vacantes?q=Go&work_mode=remote");
    expect(buildFilterCommitUrl(current, { sort: "salary_asc" })).toBe("/vacantes?q=Go&sort=salary_asc");
  });
});

describe("position labels", () => {
  const base = { pageSize: 20, nextCursor: null as string | null };
  it("«Página X de Y» and «Mostrando a–b de N vacantes» from the total", () => {
    const view = jobsPagination({ ...base, query: parse("/vacantes?pagina=3&previo=c2&cursor=c3"), itemCount: 20, nextCursor: "c4", total: { count: 137, capped: false } });
    expect(view.page).toBe(3);
    expect(view.pageLabel).toBe("Página 3 de 7");
    expect(view.rangeLabel).toBe("Mostrando 41–60 de 137 vacantes");
    expect(view.previousHref).toBe("/vacantes?pagina=2&cursor=c2");
    expect(view.nextHref).toBe("/vacantes?pagina=4&previo=c2&previo=c3&cursor=c4");
  });
  it("formats N in es-MX and marks a capped total with «+»", () => {
    const view = jobsPagination({ ...base, query: {}, itemCount: 20, nextCursor: "c2", total: { count: 1000, capped: true } });
    expect(view.pageLabel).toBe("Página 1 de 50+");
    expect(view.rangeLabel).toBe("Mostrando 1–20 de 1,000+ vacantes");
    expect(view.previousHref).toBeNull();
  });
  it("last page: no next, partial range, singular noun", () => {
    expect(jobsPagination({ ...base, query: parse("/vacantes?pagina=7&previo=c6&cursor=c7"), itemCount: 17, total: { count: 137, capped: false } }))
      .toMatchObject({ pageLabel: "Página 7 de 7", rangeLabel: "Mostrando 121–137 de 137 vacantes", nextHref: null });
    expect(jobsPagination({ ...base, query: {}, itemCount: 1, total: { count: 1, capped: false } }).rangeLabel).toBe("Mostrando 1–1 de 1 vacante");
  });
  it("never claims fewer pages than the current one, and degrades without a total", () => {
    expect(jobsPagination({ ...base, query: parse("/vacantes?pagina=9&cursor=c9"), itemCount: 3, total: { count: 40, capped: false } }).pageLabel).toBe("Página 9 de 9");
    const noTotal = jobsPagination({ ...base, query: parse("/vacantes?pagina=2&cursor=c2"), itemCount: 10 });
    expect(noTotal.pageLabel).toBe("Página 2");
    expect(noTotal.rangeLabel).toBeNull();
  });
  it("multiple pages only when there is a previous page or a next cursor", () => {
    expect(jobsPagination({ ...base, query: {}, itemCount: 5, total: { count: 5, capped: false } }).multiple).toBe(false);
    expect(jobsPagination({ ...base, query: {}, itemCount: 20, nextCursor: "c2" }).multiple).toBe(true);
    expect(jobsPagination({ ...base, query: parse("/vacantes?pagina=2&cursor=c2"), itemCount: 3 }).multiple).toBe(true);
  });
});

describe("stale cursor detection", () => {
  const status400 = (code: string) => ({ ok: false as const, error: { kind: "status" as const, status: 400, retryable: false }, envelope: { code } });
  it("a 400 that is not invalid_filter on a page with a cursor is a stale cursor", () => {
    expect(isStaleJobsCursor(status400("invalid_request"), { cursor: "old" })).toBe(true);
    expect(isStaleJobsCursor(status400("invalid_cursor"), { pagina: "3", cursor: "old" })).toBe(true);
    expect(isStaleJobsCursor(status400("invalid_filter"), { cursor: "old" })).toBe(false);
    expect(isStaleJobsCursor(status400("invalid_request"), {})).toBe(false);
    const unavailable = { ok: false as const, error: { kind: "status" as const, status: 503, retryable: true } };
    const page = { ok: true as const, data: { items: [], next_cursor: null } };
    expect(isStaleJobsCursor(unavailable, { cursor: "old" })).toBe(false);
    expect(isStaleJobsCursor(page, { cursor: "old" })).toBe(false);
  });
});
