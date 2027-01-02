import { DETAIL_PATH, safeBoardPath, type DrilldownKind } from "../drilldown";
import { STAGE_KINDS, UUID_PATTERN } from "../model";
import { periodIssues } from "../period";
import { effectivePeriod, normalizeFilters, serializeFilters, type MetricsFilters } from "../url-state";

/**
 * The detail page's query (contract v2 §5): the board filters plus the kind's own filters, in the API's names, so the
 * board's drill-down URL (`drilldown.ts`) is the API query. Validated per kind, like the backend's strict parser: an
 * unknown or malformed parameter is dropped here instead of travelling as a guaranteed 422.
 */
export const LIST_KINDS = ["deliveries", "vacancies", "placements", "reassignments", "candidates", "applications"] as const satisfies readonly DrilldownKind[];
export type ListKind = (typeof LIST_KINDS)[number];
export const isListKind = (kind: string): kind is ListKind => (LIST_KINDS as readonly string[]).includes(kind);

export type DetailParams = Record<string, string>;
/** `back`: the board the figure was opened from (validated), kept apart from the API query. */
export type DetailState = { kind: DrilldownKind; params: DetailParams; back?: string };

type Rule = { multi?: readonly string[]; one?: readonly string[]; uuid?: true; month?: true; text?: true };
const DELIVERY_RESULTS = ["on_time", "late", "overdue", "pending", "not_configured"] as const;
const CLOSE_REASONS = ["filled", "cancelled", "other", "no_reason"] as const;
const REASSIGNMENT_REASONS = ["workload", "recruiter_departure", "performance", "client_request", "other"] as const;
/** Each kind's filters in the order they are sent; `vacancy_id`, `sort` and `order` follow for every list. */
const KIND_RULES: Record<ListKind, Record<string, Rule>> = {
  deliveries: { result: { multi: DELIVERY_RESULTS }, late_bucket: { one: ["up_to_2", "from_3_to_5", "over_5"] }, commitment_month: { month: true }, attributed_to: { uuid: true } },
  vacancies: {
    scope: { one: ["activity", "assigned", "closed", "closed_assigned"] }, closed_month: { month: true }, close_reason: { multi: CLOSE_REASONS },
    closing_target: { one: ["on_time", "late", "no_target"] }, credited_to: { uuid: true },
  },
  placements: { recipient: { uuid: true }, held: { one: ["true", "false"] } },
  reassignments: { direction: { one: ["received", "lost"] }, reason: { multi: REASSIGNMENT_REASONS } },
  // Only the stalled rows can be asked for (§5.5).
  candidates: { stage_kind: { multi: STAGE_KINDS }, column_name: { text: true }, stalled: { one: ["true"] } },
  applications: { channel: { multi: ["portal", "careers_site", "manual", "unknown"] } },
};
/** Sort keys per list (§5.1–§5.6), the default first. */
export const SORTS: Record<ListKind, readonly string[]> = {
  deliveries: ["commitment_date", "business_days_late", "business_days_overdue", "target_reached_at", "delivered", "title"],
  vacancies: ["opened_at", "last_close_date", "business_days_to_close", "title"],
  placements: ["hired_at", "title", "candidate"],
  reassignments: ["performed_at", "reason", "title"],
  candidates: ["business_days_in_stage", "candidate", "title", "entered_stage_at"],
  applications: ["total", "title"],
};
const TEXT_SORTS = ["title", "candidate", "reason"];
/** The backend's default order: asc on text columns, desc on the rest. */
export const defaultOrder = (sort: string): "asc" | "desc" => TEXT_SORTS.includes(sort) ? "asc" : "desc";
/** The filter the status switch of each kind rewrites (its facet). */
export const FACET_PARAM: Record<ListKind, string> = {
  deliveries: "result", vacancies: "close_reason", placements: "held", reassignments: "reason", candidates: "column_name", applications: "channel",
};

const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
/** A column is asked for by its name (process-report-v1 §5): 80 characters at most, never blank. */
export const columnName = (value: string) => value.trim() && value.trim().length <= 80 ? value.trim() : undefined;
function readRule(values: string[], rule: Rule): string | undefined {
  if (rule.multi) {
    const kept = [...new Set(values.flatMap(value => value.split(",")).filter(value => rule.multi!.includes(value)))];
    return kept.length ? kept.join(",") : undefined;
  }
  const value = values[0];
  if (value === undefined) return undefined;
  if (rule.one) return rule.one.includes(value) ? value : undefined;
  if (rule.uuid) return UUID_PATTERN.test(value) ? value : undefined;
  if (rule.text) return columnName(value);
  return validMonth(value) ? value : undefined;
}

type Source = { get(key: string): string | null; getAll(key: string): string[] };
function normalize(kind: ListKind, source: Source): DetailParams {
  const board = normalizeFilters({
    from: source.get("from") ?? undefined, to: source.get("to") ?? undefined, recruiter_id: source.get("recruiter_id") ?? undefined,
    requester_kind: (source.get("requester_kind") ?? undefined) as MetricsFilters["requester_kind"], requester_id: source.get("requester_id") ?? undefined,
    process_kind: (source.get("process_kind") ?? undefined) as MetricsFilters["process_kind"],
  });
  // Both ends or neither: a half or invalid period falls back to the default one.
  if (!board.from || !board.to || periodIssues({ from: board.from, to: board.to }).length) { delete board.from; delete board.to; }
  const params: DetailParams = Object.fromEntries(serializeFilters(board));
  for (const [key, rule] of Object.entries(KIND_RULES[kind])) {
    const value = readRule(source.getAll(key), rule);
    if (value !== undefined) params[key] = value;
  }
  // A direction is relative to a recruiter (§5.4).
  if (params.direction && !params.recruiter_id) delete params.direction;
  const vacancy = source.get("vacancy_id");
  if (vacancy && UUID_PATTERN.test(vacancy)) params.vacancy_id = vacancy;
  const sort = source.get("sort");
  if (sort && SORTS[kind].includes(sort)) params.sort = sort;
  const order = source.get("order");
  if (order === "asc" || order === "desc") params.order = order;
  return params;
}

/** Null without a known kind. */
export function parseDetail(search: Source): DetailState | null {
  const kind = search.get("kind");
  if (!kind || !isListKind(kind)) return null;
  const back = safeBoardPath(search.get("back"));
  return { kind, params: normalize(kind, search), ...(back ? { back } : {}) };
}

/** One filter set or removed (`undefined`); the result is validated again, so a patch never adds an invalid value. */
export function withParams(state: DetailState, patch: Record<string, string | undefined>): DetailState {
  const next = new URLSearchParams(state.params);
  for (const [key, value] of Object.entries(patch)) if (value === undefined) next.delete(key); else next.set(key, value);
  return { kind: state.kind, params: isListKind(state.kind) ? normalize(state.kind, next) : {}, ...(state.back ? { back: state.back } : {}) };
}

export const detailHref = (state: DetailState) => `${DETAIL_PATH}?${new URLSearchParams({ kind: state.kind, ...state.params, ...(state.back ? { back: state.back } : {}) })}`;
/** The API query: the validated filters with the applied period (the URL one when valid, else the default). */
export function detailApiQuery(state: DetailState, today: string): URLSearchParams {
  const { from, to } = effectivePeriod(state.params, today);
  return new URLSearchParams({ from, to, ...state.params });
}
/** Back to the board the figure was opened from; without one, the board filters only (period, recruiter, requester). */
export function boardHref(state: DetailState): string {
  if (state.back) return state.back;
  const query = serializeFilters(state.params).toString();
  return `/empresa/metricas${query ? `?${query}` : ""}`;
}
