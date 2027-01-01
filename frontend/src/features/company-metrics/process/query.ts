import { UUID_PATTERN } from "../model";
import { effectivePeriod, parseFilters, serializeFilters, type MetricsFilters } from "../url-state";
import { WHATS, type What } from "./model";

/** The report and the people of one of its columns. Everything that is chosen lives in the address, so it can be shared. */
export const PROCESS_PATH = "/empresa/metricas/proceso";
export const PEOPLE_PATH = `${PROCESS_PATH}/personas`;
/** Every process at once, and the vacancies that did not start from a template. Without `template`, the one with more people. */
export const EVERY_PROCESS = "all";
export const WITHOUT_TEMPLATE = "none";

export type ProcessFilters = MetricsFilters & { template?: string; vacancy_id?: string };
export type ProcessState = ProcessFilters & { view?: "table"; column?: string };
export type PeopleState = ProcessState & { column: string; what?: What; sort?: string; order?: "asc" | "desc" };
/** The default first. */
export const PEOPLE_SORTS = ["arrived_at", "business_days", "candidate", "title"] as const;

type Source = Pick<URLSearchParams, "get">;
const COLUMN_KEY = /^c_[0-9a-f]{16}$/;
const isTemplate = (value: string) => value === EVERY_PROCESS || value === WITHOUT_TEMPLATE || UUID_PATTERN.test(value);
const kept = (value: string | null, good: (value: string) => boolean) => value !== null && good(value) ? value : undefined;
/** Only what was chosen: an absent value never leaves a key behind. */
const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as T;

export function parseProcess(params: Source): ProcessState {
  return clean({
    ...parseFilters(params),
    template: kept(params.get("template"), isTemplate), vacancy_id: kept(params.get("vacancy_id"), value => UUID_PATTERN.test(value)),
    view: params.get("view") === "table" ? "table" as const : undefined, column: kept(params.get("column"), value => COLUMN_KEY.test(value)),
  });
}
/** Null without a column: there is nobody to show. */
export function parsePeople(params: Source): PeopleState | null {
  const state = parseProcess(params);
  if (!state.column) return null;
  return clean({
    ...state, column: state.column,
    what: kept(params.get("what"), value => (WHATS as readonly string[]).includes(value)) as What | undefined,
    sort: kept(params.get("sort"), value => (PEOPLE_SORTS as readonly string[]).includes(value)),
    order: kept(params.get("order"), value => value === "asc" || value === "desc") as "asc" | "desc" | undefined,
  });
}

/** What the figures depend on: choosing a column or the table never reads them again. */
export const filtersOnly = (state: ProcessState): ProcessFilters => clean({ ...state, view: undefined, column: undefined });
function filtersOf(filters: ProcessFilters): URLSearchParams {
  const params = serializeFilters(filters);
  if (filters.template) params.set("template", filters.template);
  if (filters.vacancy_id) params.set("vacancy_id", filters.vacancy_id);
  return params;
}
export function serializeProcess(state: ProcessState): URLSearchParams {
  const params = filtersOf(state);
  if (state.view) params.set("view", state.view);
  if (state.column) params.set("column", state.column);
  return params;
}
const withWhat = (params: URLSearchParams, state: PeopleState) => {
  for (const name of ["what", "sort", "order"] as const) { const value = state[name]; if (value) params.set(name, value); }
  return params;
};
export const serializePeople = (state: PeopleState) => withWhat(serializeProcess(state), state);

const address = (base: string, params: URLSearchParams) => params.size ? `${base}?${params}` : base;
export const processHref = (state: ProcessState = {}) => address(PROCESS_PATH, serializeProcess(state));
export const peopleHref = (state: PeopleState) => address(PEOPLE_PATH, serializePeople(state));

/** What the API reads: always with a period, and without what only the screen needs. `all` is the absence of a template. */
export function processQuery(filters: ProcessFilters, today: string): URLSearchParams {
  const params = filtersOf({ ...filters, ...effectivePeriod(filters, today) });
  if (params.get("template") === EVERY_PROCESS) params.delete("template");
  return params;
}
export function peopleQuery(state: PeopleState, today: string): URLSearchParams {
  const params = processQuery(state, today);
  params.set("column", state.column);
  return withWhat(params, state);
}
