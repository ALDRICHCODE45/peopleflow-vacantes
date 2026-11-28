/**
 * Candidate catalog pagination over the keyset `GET /v2/jobs` (no prev_cursor,
 * no offsets): the page number and the cursor stack live in the URL (see
 * `url.ts`, MAX_PREVIOUS_CURSORS), so every page is a shareable, server-rendered
 * link and browser back/forward works. No jump to an arbitrary page.
 */
import type { PublicJobsTotal } from "./types";
import { buildJobsUrl, buildNextJobsUrl, PAGE_KEYS, selectedValues, type JobsQuery } from "./url";

/** The backend default page size (`limit` is never sent; the list has always used it). */
export const JOBS_PAGE_SIZE = 20;

const number = new Intl.NumberFormat("es-MX");

export function jobsPageNumber(query: JobsQuery): number {
  return query.cursor ? Number(query.pagina ?? 2) : 1;
}

/** Same filters and sort, page 1. */
export function jobsFirstPageQuery(query: JobsQuery): JobsQuery {
  return Object.fromEntries(Object.entries(query).filter(([key]) => !PAGE_KEYS.includes(key))) as JobsQuery;
}

export function jobsNextPageUrl(query: JobsQuery, nextCursor: string): string {
  return buildNextJobsUrl(buildJobsUrl(query), nextCursor);
}

/** «Anterior» pops the stack; `null` on page 1 or once the kept cursors run out (beyond the URL window). */
export function jobsPreviousPageUrl(query: JobsQuery): string | null {
  const page = jobsPageNumber(query);
  if (page === 1) return null;
  if (page === 2) return buildJobsUrl(jobsFirstPageQuery(query));
  const stack = selectedValues(query.previo);
  if (!stack.length) return null;
  return buildJobsUrl({ ...query, pagina: String(page - 1), previo: stack.slice(0, -1), cursor: stack[stack.length - 1] });
}

export type JobsPaginationView = {
  page: number;
  /** More than one page exists (a previous page or a next cursor). */
  multiple: boolean;
  previousHref: string | null;
  nextHref: string | null;
  firstHref: string;
  pageLabel: string;
  /** `null` without a total: the range would rest on a page size the response does not confirm. */
  rangeLabel: string | null;
};

export function jobsPagination({ query, itemCount, nextCursor, total, pageSize = JOBS_PAGE_SIZE }: {
  query: JobsQuery; itemCount: number; nextCursor: string | null; total?: PublicJobsTotal; pageSize?: number;
}): JobsPaginationView {
  const page = jobsPageNumber(query);
  const previousHref = jobsPreviousPageUrl(query);
  const nextHref = nextCursor ? jobsNextPageUrl(query, nextCursor) : null;
  const plus = total?.capped ? "+" : "";
  // A count that shifted under the reader never shows fewer pages than the current one.
  const pageCount = total ? Math.max(page, Math.ceil(total.count / pageSize)) : null;
  const from = (page - 1) * pageSize + 1;
  const to = from + itemCount - 1;
  const noun = total && total.count === 1 && !total.capped ? "vacante" : "vacantes";
  return {
    page,
    multiple: page > 1 || nextHref !== null,
    previousHref,
    nextHref,
    firstHref: buildJobsUrl(jobsFirstPageQuery(query)),
    pageLabel: pageCount === null ? `Página ${number.format(page)}` : `Página ${number.format(page)} de ${number.format(pageCount)}${plus}`,
    rangeLabel: total ? `Mostrando ${number.format(from)}–${number.format(to)} de ${number.format(total.count)}${plus} ${noun}` : null,
  };
}


/** Structural view of a list read (the transport stays behind the guarded API functions). */
type ListOutcome = { ok: true } | { ok: false; error: { kind: string; status?: number }; envelope?: { code: string } };

/**
 * A 400 on a page with a cursor that is not `invalid_filter` is a stale or
 * malformed cursor (the backend answers `invalid_request`; `invalid_cursor` is
 * accepted too): the page resets to page 1 with a notice.
 */
export function isStaleJobsCursor(result: ListOutcome, query: JobsQuery): boolean {
  return !result.ok && result.error.kind === "status" && result.error.status === 400
    && result.envelope !== undefined && result.envelope.code !== "invalid_filter" && Boolean(query.cursor);
}
