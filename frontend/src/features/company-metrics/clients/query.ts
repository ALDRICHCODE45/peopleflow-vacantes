import { deliveryHref, deliveryPeriod, parseDelivery, type DeliveryFilters } from "../delivery/query";
import { drilldownHref } from "../drilldown";
import type { Requester } from "../model";
import type { Period } from "../period";
import { NO_REQUESTER, serializeFilters } from "../url-state";

/** The report of clients and areas. What is chosen lives in the address; a replacement is not a new request, so there is no kind of process. */
export const CLIENTS_PATH = "/empresa/metricas/clientes";
export type ClientsFilters = Omit<DeliveryFilters, "process_kind">;
/** `open`: the client whose figures are open. */
export type ClientsState = ClientsFilters & { open?: string };

const clean = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as T;
export function parseClients(params: Pick<URLSearchParams, "get">): ClientsState {
  const open = params.get("open");
  return clean({ ...parseDelivery(params), process_kind: undefined, who: undefined, by: undefined, open: open && /^[\w-]{1,64}$/.test(open) ? open : undefined });
}
export const filtersOnly = (state: ClientsState): ClientsFilters => clean({ ...state, open: undefined });
export function serializeClients({ open, ...filters }: ClientsState): URLSearchParams {
  const params = serializeFilters({ ...filters, process_kind: undefined });
  if (filters.template) params.set("template", filters.template);
  if (open) params.set("open", open);
  return params;
}
export function clientsHref(state: ClientsState = {}): string {
  const params = serializeClients(state);
  return params.size ? `${CLIENTS_PATH}?${params}` : CLIENTS_PATH;
}
export const clientsQuery = (filters: ClientsFilters, today: string): URLSearchParams => serializeClients({ ...filtersOnly(filters), ...deliveryPeriod(filters, today) });

/** The same filters, of one client only. */
const only = (requester: Requester) => ({ requester_kind: requester?.kind, requester_id: requester?.id ?? NO_REQUESTER });
export const deliveriesOf = (requester: Requester, filters: ClientsFilters, period: Period) => deliveryHref({ ...filters, from: period.from, to: period.to, ...only(requester) });
export function vacanciesOf(requester: Requester, filters: ClientsFilters, period: Period): string | null {
  return drilldownHref({ kind: "vacancies", params: { scope: "assigned" } }, { ...filters, from: period.from, to: period.to, ...only(requester) });
}
