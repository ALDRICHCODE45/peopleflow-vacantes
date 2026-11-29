/**
 * Candidate catalog pagination over `GET /v2/jobs?page=&limit=`: the page
 * number and the page size live in the URL (`pagina`, `por_pagina`; see
 * `url.ts`), so every page is a shareable, server-rendered link and browser
 * back/forward works. `total` is exact up to 1000; beyond that the last page is
 * ceil(1000 / limit).
 */
import type { PublicJobsTotal } from "./types";
import { buildJobsUrl, JOBS_PAGE_SIZE, JOBS_PAGE_SIZES, jobsMaxPage, PAGE_KEYS, type JobsQuery } from "./url";

export { JOBS_PAGE_SIZE, JOBS_PAGE_SIZES };
export type JobsPageSize = (typeof JOBS_PAGE_SIZES)[number];

const number = new Intl.NumberFormat("es-MX");

export function jobsPageNumber(query: JobsQuery): number {
  return query.pagina ? Number(query.pagina) : 1;
}

export function jobsPageSize(query: JobsQuery): number {
  return query.por_pagina ? Number(query.por_pagina) : JOBS_PAGE_SIZE;
}

/** Same filters and sort, page 1 at the default page size (the reset after an invalid page). */
export function jobsFirstPageQuery(query: JobsQuery): JobsQuery {
  return Object.fromEntries(Object.entries(query).filter(([key]) => !PAGE_KEYS.includes(key))) as JobsQuery;
}

/** Same filters, sort and page size, the given page. */
export function jobsPageUrl(query: JobsQuery, page: number): string {
  return buildJobsUrl({ ...query, pagina: String(page) });
}

/** A page size change starts again from page 1. */
export function jobsPerPageUrl(query: JobsQuery, size: number): string {
  return buildJobsUrl({ ...query, pagina: undefined, por_pagina: String(size) });
}

/**
 * The page numbers to show («más números»): the first two and the last two
 * pages and two on each side of the current one, with `"gap"` («…») for the
 * pages left out. A gap of exactly one page shows that page instead.
 */
export function jobsPageItems(current: number, count: number): (number | "gap")[] {
  const last = Math.max(1, count);
  const shown = new Set<number>();
  for (const page of [1, 2, last - 1, last, current - 2, current - 1, current, current + 1, current + 2]) {
    if (page >= 1 && page <= last) shown.add(page);
  }
  const sorted = [...shown].sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  sorted.forEach((page, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && page - previous === 2) items.push(previous + 1);
    else if (previous !== undefined && page - previous > 2) items.push("gap");
    items.push(page);
  });
  return items;
}

/** The last real page for a total: ceil(count / limit), at least 1 and at most ceil(1000 / limit). */
export function jobsLastPage(total: PublicJobsTotal, pageSize: number): number {
  return Math.min(jobsMaxPage(pageSize), Math.max(1, Math.ceil(total.count / pageSize)));
}

export type JobsPageItem = { page: number; href: string; current: boolean } | { gap: true; key: string };

export type JobsPaginationView = {
  page: number;
  pageCount: number;
  pageSize: number;
  /** Each page as a link, `{ gap }` for «…». */
  items: JobsPageItem[];
  /** `null` where the direction does not apply (rendered disabled, never as a link). */
  firstHref: string | null;
  previousHref: string | null;
  nextHref: string | null;
  lastHref: string | null;
  /** «Página X de Y» (position line and phone pager). */
  pageLabel: string;
  /** `null` without a total: the range would rest on a count the response does not give. */
  rangeLabel: string | null;
  /** The page-size choices, each starting again from page 1. */
  sizes: { size: JobsPageSize; href: string }[];
};

export function jobsPagination({ query, itemCount, nextCursor, total }: {
  query: JobsQuery; itemCount: number; nextCursor: string | null; total?: PublicJobsTotal;
}): JobsPaginationView {
  const page = jobsPageNumber(query);
  const pageSize = jobsPageSize(query);
  // A count that shifted under the reader never shows fewer pages than the current one.
  // Without a total, only the pages known so far: this one and, with a next cursor, the next.
  const known = total ? jobsLastPage(total, pageSize) : nextCursor ? page + 1 : page;
  const pageCount = Math.max(page, known);
  const plus = total?.capped ? "+" : "";
  const from = (page - 1) * pageSize + 1;
  const to = from + itemCount - 1;
  const noun = total && total.count === 1 && !total.capped ? "vacante" : "vacantes";
  return {
    page,
    pageCount,
    pageSize,
    items: jobsPageItems(page, pageCount).map((item, index) => item === "gap" ? { gap: true as const, key: `gap-${index}` } : { page: item, href: jobsPageUrl(query, item), current: item === page }),
    firstHref: page > 1 ? jobsPageUrl(query, 1) : null,
    previousHref: page > 1 ? jobsPageUrl(query, page - 1) : null,
    nextHref: page < pageCount ? jobsPageUrl(query, page + 1) : null,
    lastHref: total && page < pageCount ? jobsPageUrl(query, pageCount) : null,
    pageLabel: `Página ${number.format(page)} de ${number.format(pageCount)}${plus}`,
    rangeLabel: total ? `Mostrando ${number.format(from)}–${number.format(to)} de ${number.format(total.count)}${plus} ${noun}` : null,
    sizes: JOBS_PAGE_SIZES.map(size => ({ size, href: jobsPerPageUrl(query, size) })),
  };
}

/** Structural view of a list read (the transport stays behind the guarded API functions). */
type ListOutcome =
  | { ok: true; data?: { items: readonly unknown[]; next_cursor?: string | null; total?: PublicJobsTotal } }
  | { ok: false; error: { kind: string; status?: number }; envelope?: { code: string } };

/**
 * A 400 that is not `invalid_filter` on a read with a page or a page size is a
 * page the backend no longer serves (`invalid_request`; `invalid_cursor` is
 * accepted too): the page resets to page 1 with a notice.
 */
export function isInvalidJobsPage(result: ListOutcome, query: JobsQuery): boolean {
  return !result.ok && result.error.kind === "status" && result.error.status === 400
    && result.envelope !== undefined && result.envelope.code !== "invalid_filter" && PAGE_KEYS.some(key => query[key as keyof JobsQuery] !== undefined);
}

/** A page past the end (no items, but a total above zero, on page > 1): the URL of the last real page, else `null`. */
export function jobsPastEndUrl(result: ListOutcome, query: JobsQuery): string | null {
  if (!result.ok || !result.data || result.data.items.length > 0 || !result.data.total || result.data.total.count === 0) return null;
  const page = jobsPageNumber(query);
  const last = jobsLastPage(result.data.total, jobsPageSize(query));
  return page > 1 && last < page ? jobsPageUrl(query, last) : null;
}
