/** URL-owned public search. Codes are exact; catalog membership is server-owned. */
import { EDUCATION_LEVELS, SENIORITIES, yearsOfExperienceSchema } from "../candidate/model";
import { countryCodeSchema, municipalityCodeSchema, stateCodeSchema } from "../geo/model";
import { COMPENSATION_BASES, COMPENSATION_CURRENCIES, COMPENSATION_MONEY_PATTERN, COMPENSATION_PAY_PERIODS } from "./drafts/compensation";
import { CONTRACT_TYPES, PROFESSIONAL_AREAS, WORK_MODES, WORK_SCHEDULES } from "./drafts/scalars";

export const MULTI_KEYS = ["state", "municipality", "work_mode", "language", "seniority"] as const;
type MultiKey = (typeof MULTI_KEYS)[number];
export const SALARY_AMOUNT_KEYS = ["salary_min", "salary_max"] as const;
export const SALARY_UNIT_KEYS = ["salary_currency", "salary_period", "salary_basis"] as const;
const SALARY_KEYS = [...SALARY_AMOUNT_KEYS, ...SALARY_UNIT_KEYS] as const;
const SINGLE_KEYS = ["q", "applicant_country", "work_schedule", "contract_type", "professional_area", ...SALARY_KEYS, "years_of_experience", "education_level", "sort", "pagina", "cursor"] as const;
type SingleKey = (typeof SINGLE_KEYS)[number];
/**
 * Page state (URL-only, never sent to `GET /v2/jobs`): `pagina` is the page
 * number, `previo` the ordered cursors of the previous pages (page 2 first) and
 * `cursor` the current page's cursor, the only one the API receives. Page 1
 * carries none of them; a cursor without `pagina` (the old «Ver más» links) is
 * page 2.
 */
const PAGE_STACK_KEY = "previo";
/**
 * URL bound: at most this many previous cursors travel (≈300 bytes each), the
 * most recent ones. From a page deeper than the window, «Anterior» walks back
 * through the kept cursors; once they run out it cannot rebuild the page before
 * and the controls offer the first page instead. Browser back/forward is
 * unaffected (every page is its own history entry).
 */
export const MAX_PREVIOUS_CURSORS = 9;
export type JobsQueryKey = MultiKey | SingleKey | typeof PAGE_STACK_KEY;
// Scalar inputs remain accepted for existing single-value links and callers.
export type JobsQuery = Partial<Record<SingleKey, string> & Record<MultiKey | typeof PAGE_STACK_KEY, string | readonly string[]>>;
export type JobsFilterPatch = Omit<JobsQuery, "cursor" | "pagina" | typeof PAGE_STACK_KEY>;
/** Keys that position the list rather than filter it. */
export const PAGE_KEYS: readonly string[] = ["pagina", PAGE_STACK_KEY, "cursor"];
const ORDER: readonly JobsQueryKey[] = ["q", ...MULTI_KEYS, "applicant_country", "work_schedule", "contract_type", "professional_area", ...SALARY_KEYS, "years_of_experience", "education_level", "sort", "pagina", PAGE_STACK_KEY, "cursor"];
/** Public listing orders (`sort` of `GET /v2/jobs`). `recent` is the default and never travels in the URL. */
export const JOBS_SORTS = ["recent", "salary_desc", "salary_asc"] as const;
export type JobsSort = (typeof JOBS_SORTS)[number];
export function jobsSortOf(query: JobsQuery): JobsSort {
  return (JOBS_SORTS as readonly string[]).includes(query.sort ?? "") ? (query.sort as JobsSort) : "recent";
}
/** SAL-8: units a salary amount falls back to when the link omits them. */
export const DEFAULT_SALARY_UNITS = { salary_currency: "MXN", salary_period: "monthly", salary_basis: "gross" } as const;
// Salary units and amounts use the compensation catalogs and money grammar
// (contract §4.6), the same ones `GET /v2/jobs` validates.
const ENUMS = { seniority: SENIORITIES, education_level: EDUCATION_LEVELS, work_mode: WORK_MODES, work_schedule: WORK_SCHEDULES, contract_type: CONTRACT_TYPES, professional_area: PROFESSIONAL_AREAS, salary_currency: COMPENSATION_CURRENCIES, salary_period: COMPENSATION_PAY_PERIODS, salary_basis: COMPENSATION_BASES };
export function selectedValues(value: string | readonly string[] | undefined): readonly string[] {
  return value === undefined ? [] : typeof value === "string" ? [value] : value;
}
function validState(value: string) { return stateCodeSchema.safeParse(value).success && Number(value) >= 1 && Number(value) <= 32; }
function canonicalValue(key: JobsQueryKey, value: string): string | undefined {
  if (key === "q") return value.trim() || undefined;
  if (key === "cursor" || key === PAGE_STACK_KEY) return value || undefined;
  if (key === "pagina") return /^[1-9]\d{0,3}$/.test(value) && value !== "1" ? value : undefined;
  // Default order omitted; an unknown order falls back to it instead of breaking the page.
  if (key === "sort") return value !== "recent" && (JOBS_SORTS as readonly string[]).includes(value) ? value : undefined;
  // Codes stay opaque; as with geography, catalog membership is server-owned.
  if (key === "language") return /^[a-z]{2,3}$/.test(value) ? value : undefined;
  if (key === "years_of_experience") return yearsOfExperienceSchema.safeParse(value).success ? value : undefined;
  if (key === "state") return validState(value) ? value : undefined;
  if (key === "municipality") return municipalityCodeSchema.safeParse(value).success && validState(value.slice(0, 2)) && Number(value.slice(2)) > 0 ? value : undefined;
  if (key === "applicant_country") return countryCodeSchema.safeParse(value).success ? value : undefined;
  if (key === "salary_min" || key === "salary_max") return COMPENSATION_MONEY_PATTERN.test(value) ? value : undefined;
  return (ENUMS[key] as readonly string[]).includes(value) ? value : undefined;
}
/**
 * The salary keys form one filter, from already-canonical single values:
 * without an amount the units mean nothing and are dropped; an amount gets the
 * default for each missing unit; a minimum above the maximum drops the whole
 * group, mirroring the server's `invalid_filter`.
 */
function canonicalSalary(query: JobsQuery): JobsQuery {
  const out: JobsQuery = { ...query };
  for (const key of SALARY_KEYS) delete out[key];
  const { salary_min: min, salary_max: max } = query;
  if (min === undefined && max === undefined) return out;
  if (min !== undefined && max !== undefined && Number(min) > Number(max)) return out;
  if (min !== undefined) out.salary_min = min;
  if (max !== undefined) out.salary_max = max;
  for (const key of SALARY_UNIT_KEYS) out[key] = query[key] ?? DEFAULT_SALARY_UNITS[key];
  return out;
}
/**
 * Page state is canonical only on top of a cursor: without one the page is 1
 * and nothing travels; with one the page is at least 2 and only the most
 * recent previous cursors that page can have (`pagina - 2`, at most
 * MAX_PREVIOUS_CURSORS) are kept, in order.
 */
function canonicalPage(query: JobsQuery): JobsQuery {
  const out: JobsQuery = { ...query };
  delete out.pagina;
  delete out[PAGE_STACK_KEY];
  if (out.cursor === undefined) return out;
  const page = Number(query.pagina ?? 2);
  out.pagina = String(page);
  const keep = Math.min(MAX_PREVIOUS_CURSORS, page - 2);
  const stack = selectedValues(query[PAGE_STACK_KEY]);
  if (keep > 0 && stack.length) out[PAGE_STACK_KEY] = stack.slice(-keep);
  return out;
}
/** One canonical query from raw values per key (a single key counts only with exactly one value). */
function canonicalize(values: (key: JobsQueryKey) => readonly string[]): JobsQuery {
  const parsed: JobsQuery = {};
  for (const key of MULTI_KEYS) {
    const kept = [...new Set(values(key).filter(value => canonicalValue(key, value) !== undefined))];
    if (kept.length) parsed[key] = kept;
  }
  for (const key of SINGLE_KEYS) {
    const raw = values(key);
    if (raw.length !== 1) continue;
    const value = canonicalValue(key, raw[0]);
    if (value !== undefined) parsed[key] = value;
  }
  // Cursors are opaque and ordered: no deduplication.
  const stack = values(PAGE_STACK_KEY).filter(value => canonicalValue(PAGE_STACK_KEY, value) !== undefined);
  if (stack.length) parsed[PAGE_STACK_KEY] = stack;
  return canonicalPage(canonicalSalary(parsed));
}
function serialize(query: JobsQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ORDER) for (const value of selectedValues(query[key])) params.append(key, value);
  return params;
}
export function parseJobsQuery(query: string): JobsQuery {
  const params = new URLSearchParams(query);
  return canonicalize(key => params.getAll(key));
}
export function buildJobsUrl(query: JobsQuery): string {
  const params = serialize(canonicalize(key => selectedValues(query[key])));
  return params.size ? `/vacantes?${params}` : "/vacantes";
}
/** Canonical `GET /v2/jobs` search (`""` or `"?..."`): the filters and the current cursor, without the URL-only page state. */
export function buildJobsApiSearch(query: JobsQuery): string {
  const canonical = canonicalize(key => selectedValues(query[key]));
  delete canonical.pagina;
  delete canonical[PAGE_STACK_KEY];
  const params = serialize(canonical);
  return params.size ? `?${params}` : "";
}
export function isCanonicalJobsQuery(query: string): boolean {
  const raw = new URLSearchParams(query);
  const canonical = new URLSearchParams(buildJobsUrl(parseJobsQuery(query)).split("?")[1]);
  return raw.size === canonical.size && [...raw.keys()].every(key => JSON.stringify(raw.getAll(key)) === JSON.stringify(canonical.getAll(key)));
}
export function buildFilterCommitUrl(currentUrl: string, patch: JobsFilterPatch): string {
  const parsed = parseJobsQuery(currentUrl.split("?")[1] ?? "");
  return buildJobsUrl({ ...parsed, ...patch, cursor: undefined, pagina: undefined, [PAGE_STACK_KEY]: undefined });
}
/** The page after the current one: the current cursor (if any) joins the stack and `cursor` becomes the next one. */
export function buildNextJobsUrl(currentUrl: string, cursor: string): string {
  const current = parseJobsQuery(currentUrl.split("?")[1] ?? "");
  const page = current.cursor === undefined ? 1 : Number(current.pagina);
  const stack = page >= 2 ? [...selectedValues(current[PAGE_STACK_KEY]), current.cursor as string] : [];
  return buildJobsUrl({ ...current, pagina: String(page + 1), [PAGE_STACK_KEY]: stack, cursor });
}
