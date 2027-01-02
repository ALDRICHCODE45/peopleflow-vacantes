import { UUID_PATTERN } from "../model";
import { periodIssues, shortcutPeriod, type Period } from "../period";
import { WITHOUT_TEMPLATE } from "../process/query";
import { parseFilters, serializeFilters, type MetricsFilters } from "../url-state";
import { KINDS, type Kind } from "./model";

/** The report of the delivery time. Everything that is chosen lives in the address, so it can be shared. */
export const DELIVERY_PATH = "/empresa/metricas/entregas";
export type DeliveryFilters = MetricsFilters & { template?: string };
/** `who`: one or two people compared in the chart. */
export type DeliveryState = DeliveryFilters & { who?: string[]; by?: Kind };
export const MOST_COMPARED = 2;

const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as T;
export function parseDelivery(params: Pick<URLSearchParams, "get">): DeliveryState {
  const template = params.get("template"), by = params.get("by"), who = [...new Set((params.get("who") ?? "").split(",").filter(id => UUID_PATTERN.test(id)))].slice(0, MOST_COMPARED);
  return clean({
    ...parseFilters(params), template: template && (template === WITHOUT_TEMPLATE || UUID_PATTERN.test(template)) ? template : undefined,
    who: who.length ? who : undefined, by: (KINDS as readonly (string | null)[]).includes(by) && by !== KINDS[0] ? by as Kind : undefined,
  });
}
export const filtersOnly = (state: DeliveryState): DeliveryFilters => clean({ ...state, who: undefined, by: undefined });
export function serializeDelivery({ who, by, ...filters }: DeliveryState): URLSearchParams {
  const params = serializeFilters(filters);
  if (filters.template) params.set("template", filters.template);
  if (who?.length) params.set("who", who.join(","));
  if (by) params.set("by", by);
  return params;
}
export function deliveryHref(state: DeliveryState = {}): string {
  const params = serializeDelivery(state);
  return params.size ? `${DELIVERY_PATH}?${params}` : DELIVERY_PATH;
}

/** Few vacancies are delivered in three months: unless somebody chose dates, the report looks at twelve. */
export function deliveryPeriod(filters: MetricsFilters, today: string): Period {
  const period = { from: filters.from ?? "", to: filters.to ?? "" };
  return periodIssues(period).length ? shortcutPeriod("last_12_months", today) : period;
}
export const deliveryQuery = (filters: DeliveryFilters, today: string): URLSearchParams => serializeDelivery({ ...filtersOnly(filters), ...deliveryPeriod(filters, today) });
