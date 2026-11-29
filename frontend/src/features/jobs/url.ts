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
const SINGLE_KEYS = ["q", "applicant_country", "work_schedule", "contract_type", "professional_area", ...SALARY_KEYS, "years_of_experience", "education_level", "sort", "pagina", "por_pagina"] as const;
type SingleKey = (typeof SINGLE_KEYS)[number];
/**
 * Page state: `pagina` is the page number (omitted on page 1) and `por_pagina`
 * the page size, 10, 20 or 50 (omitted for 20, the default). The list read
 * sends them as `page` and `limit`; the UI never sends a cursor. Links from the
 * former cursor pager (`cursor`, `previo`) are page 1 of the same search.
 */
export const JOBS_PAGE_SIZES = [10, 20, 50] as const;
export const JOBS_PAGE_SIZE = 20;
/** `total` is exact up to this many vacancies; the backend serves pages up to ceil(1000 / limit). */
export const JOBS_TOTAL_CAP = 1000;
const LEGACY_PAGE_KEYS = ["cursor", "previo"] as const;
export type JobsQueryKey = MultiKey | SingleKey;
// Scalar inputs remain accepted for existing single-value links and callers.
export type JobsQuery = Partial<Record<SingleKey, string> & Record<MultiKey, string | readonly string[]>>;
export type JobsFilterPatch = Omit<JobsQuery, "pagina" | "por_pagina">;
/** Keys that position the list rather than filter it. */
export const PAGE_KEYS: readonly string[] = ["pagina", "por_pagina"];
const ORDER: readonly JobsQueryKey[] = ["q", ...MULTI_KEYS, "applicant_country", "work_schedule", "contract_type", "professional_area", ...SALARY_KEYS, "years_of_experience", "education_level", "sort", "pagina", "por_pagina"];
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
  // Any positive integer; canonicalPage clamps it to the last servable page.
  if (key === "pagina") return /^[1-9]\d*$/.test(value) && value !== "1" ? value : undefined;
  if (key === "por_pagina") return value !== String(JOBS_PAGE_SIZE) && (JOBS_PAGE_SIZES as readonly number[]).map(String).includes(value) ? value : undefined;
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
/** The last page the backend serves for a page size: ceil(1000 / limit). */
export function jobsMaxPage(pageSize: number): number {
  return Math.ceil(JOBS_TOTAL_CAP / pageSize);
}
/** `pagina` beyond the last servable page for its `por_pagina` is clamped to it. */
function canonicalPage(query: JobsQuery): JobsQuery {
  const out: JobsQuery = { ...query };
  if (out.pagina === undefined) return out;
  const max = jobsMaxPage(Number(out.por_pagina ?? JOBS_PAGE_SIZE));
  if (Number(out.pagina) > max) out.pagina = String(max);
  return out;
}
/** One canonical query from raw values per key (a single key counts only with exactly one value). */
function canonicalize(values: (key: string) => readonly string[]): JobsQuery {
  const parsed: JobsQuery = {};
  for (const key of MULTI_KEYS) {
    const kept = [...new Set(values(key).filter(value => canonicalValue(key, value) !== undefined))];
    // Modality is single choice (one segmented control): a link with several
    // modes keeps the first in catalog order (onsite, remote, hybrid).
    if (key === "work_mode" && kept.length > 1) kept.splice(0, kept.length, WORK_MODES.find(mode => kept.includes(mode))!);
    if (kept.length) parsed[key] = kept;
  }
  for (const key of SINGLE_KEYS) {
    const raw = values(key);
    if (raw.length !== 1) continue;
    const value = canonicalValue(key, raw[0]);
    if (value !== undefined) parsed[key] = value;
  }
  // A link from the former cursor pager cannot be mapped to a page number: page 1.
  if (LEGACY_PAGE_KEYS.some(key => values(key).length)) delete parsed.pagina;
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
  const params = serialize(canonicalize(key => selectedValues(query[key as JobsQueryKey])));
  return params.size ? `/vacantes?${params}` : "/vacantes";
}
/** Canonical filters and sort for `GET /v2/jobs`, without the page state. */
function filterParams(query: JobsQuery): { params: URLSearchParams; canonical: JobsQuery } {
  const canonical = canonicalize(key => selectedValues(query[key as JobsQueryKey]));
  const params = serialize({ ...canonical, pagina: undefined, por_pagina: undefined });
  return { params, canonical };
}
/** Canonical list read search (`""` or `"?..."`): the filters, then `page` and `limit` from `pagina` and `por_pagina` (each only when not the default). */
export function buildJobsApiSearch(query: JobsQuery): string {
  const { params, canonical } = filterParams(query);
  if (canonical.pagina) params.append("page", canonical.pagina);
  if (canonical.por_pagina) params.append("limit", canonical.por_pagina);
  return params.size ? `?${params}` : "";
}
/** Filters and sort only (`""` or `"?..."`): reads that are not the paged catalog (related vacancies) never send the catalog's page or page size. */
export function buildJobsFilterApiSearch(query: JobsQuery): string {
  const { params } = filterParams(query);
  return params.size ? `?${params}` : "";
}
export function isCanonicalJobsQuery(query: string): boolean {
  const raw = new URLSearchParams(query);
  const canonical = new URLSearchParams(buildJobsUrl(parseJobsQuery(query)).split("?")[1]);
  return raw.size === canonical.size && [...raw.keys()].every(key => JSON.stringify(raw.getAll(key)) === JSON.stringify(canonical.getAll(key)));
}
/** A filter, search or sort change: page 1, same page size. */
export function buildFilterCommitUrl(currentUrl: string, patch: JobsFilterPatch): string {
  const parsed = parseJobsQuery(currentUrl.split("?")[1] ?? "");
  return buildJobsUrl({ ...parsed, ...patch, pagina: undefined });
}
