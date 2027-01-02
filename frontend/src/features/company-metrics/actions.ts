"use server";

import { getActionAccessToken } from "@/lib/auth/action-session";
import {
  getClosures, getCompanyAccess, getCompliance, getDelays, getDeliveries, getOrigin, getPipeline, getPlacements, getRecruiter, getSummary, listReassignments,
  listRecruiters, listVacancies, type MetricsClientFailure,
  getClientsReport, getDeliveryTime, getProcess, invalidRequest, listDetail, listProcessPeople,
} from "./client";
import { detailApiQuery, isListKind, parseDetail } from "./detail/query";
import { toMetricsFailure } from "./failure";
import {
  metricsAllowed, type ClosuresSection, type ComplianceSection, type DelaysSection, type OriginSection, type PipelineSection, type DeliveriesDetail, type MetricsAccess, type MetricsFailure, type MetricsResult, type MetricsSummary,
  type DetailPage, type PlacementsDetail, type ReassignmentPage, type RecruiterCard, type RecruiterDetail, type RecruiterList, type RecruiterPage, type VacancyPage,
} from "./model";
import type { ClientsReport } from "./clients/model";
import { clientsQuery, parseClients, type ClientsFilters } from "./clients/query";
import type { DeliveryTime } from "./delivery/model";
import { deliveryQuery, parseDelivery, type DeliveryFilters } from "./delivery/query";
import { mexicoToday } from "./period";
import type { PeoplePage, ShownReport } from "./process/model";
import { EVERY_PROCESS, parsePeople, parseProcess, peopleQuery, processQuery, WITHOUT_TEMPLATE, type ProcessFilters } from "./process/query";
import { apiQuery, effectivePeriod, type MetricsFilters } from "./url-state";

const unauthenticated: MetricsFailure = { ok: false, reason: "unauthenticated", reference: {} };
const noResponse: MetricsFailure = { ok: false, reason: "no_response", reference: {} };
/** Recruiter cards are company scale (tens); the cap only stops a runaway cursor. */
const MAX_RECRUITER_PAGES = 20;

async function withToken<T>(run: (token: string) => Promise<T | MetricsFailure>): Promise<T | MetricsFailure> {
  try {
    const token = await getActionAccessToken();
    if (!token?.trim()) return unauthenticated;
    return await run(token);
  } catch { return noResponse; }
}

/** The page decides from the membership role before reading any metric; the API gate stays the authority (§1.2). */
export async function loadMetricsAccessAction(): Promise<MetricsAccess> {
  return withToken(async token => {
    const result = await getCompanyAccess(token);
    if (result.ok) return metricsAllowed(result.data.role) ? { kind: "allowed", role: result.data.role } : { kind: "restricted" };
    const failure = toMetricsFailure(result);
    return failure.reason === "not_found" || failure.reason === "forbidden" ? { kind: "restricted" } : failure;
  });
}

/** Every recruiter card of the period: the table sorts the whole set, so all pages are read. */
async function readRecruiterList(token: string, query: URLSearchParams): Promise<MetricsResult<RecruiterList>> {
  const items: RecruiterCard[] = [];
  let first: RecruiterPage | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < MAX_RECRUITER_PAGES; page += 1) {
    const result = await listRecruiters(token, query, cursor);
    if (!result.ok) return toMetricsFailure(result);
    first ??= result.data;
    items.push(...result.data.items);
    if (!result.data.next_cursor) break;
    cursor = result.data.next_cursor;
  }
  // The pages come from one snapshot, so the first page's `as_of` and version describe the whole list.
  return { ok: true, data: { items, definitions_version: first?.definitions_version ?? "", ...(first?.as_of && { as_of: first.as_of }) } };
}
async function readRecruiters(token: string, query: URLSearchParams): Promise<MetricsResult<RecruiterCard[]>> {
  const list = await readRecruiterList(token, query);
  return list.ok ? { ok: true, data: list.data.items } : list;
}

export type Overview = { summary: MetricsSummary; recruiters: RecruiterCard[] };
/** Summary and every recruiter card of the period (v1 board; the v2 board loads each section on its own). */
export async function loadOverviewAction(filters: MetricsFilters): Promise<MetricsResult<Overview>> {
  return withToken(async token => {
    const query = apiQuery(filters, mexicoToday());
    const [summary, recruiters] = await Promise.all([getSummary(token, query), readRecruiters(token, query)]);
    if (!summary.ok) return toMetricsFailure(summary);
    if (!recruiters.ok) return recruiters;
    return { ok: true, data: { summary: summary.data, recruiters: recruiters.data } };
  });
}

type SectionRead<T> = (token: string, query: URLSearchParams) => Promise<{ ok: true; data: T } | MetricsClientFailure>;
const section = <T>(read: SectionRead<T>) => (filters: MetricsFilters): Promise<MetricsResult<T>> => withToken(async token => {
  const result = await read(token, apiQuery(filters, mexicoToday()));
  return result.ok ? result : toMetricsFailure(result);
});
/** v2 §4: one action per board section, so each section loads, fails and retries on its own. */
export async function loadSummaryAction(filters: MetricsFilters): Promise<MetricsResult<MetricsSummary>> { return section(getSummary)(filters); }
export async function loadClosuresAction(filters: MetricsFilters): Promise<MetricsResult<ClosuresSection>> { return section(getClosures)(filters); }
export async function loadComplianceAction(filters: MetricsFilters): Promise<MetricsResult<ComplianceSection>> { return section(getCompliance)(filters); }
export async function loadPipelineAction(filters: MetricsFilters): Promise<MetricsResult<PipelineSection>> { return section(getPipeline)(filters); }
export async function loadDelaysAction(filters: MetricsFilters): Promise<MetricsResult<DelaysSection>> { return section(getDelays)(filters); }
export async function loadOriginAction(filters: MetricsFilters): Promise<MetricsResult<OriginSection>> { return section(getOrigin)(filters); }
export async function loadRecruitersAction(filters: MetricsFilters): Promise<MetricsResult<RecruiterCard[]>> {
  return withToken(token => readRecruiters(token, apiQuery(filters, mexicoToday())));
}
/** The same cards with the snapshot's `as_of` and definitions version, for the full table page's «Actualizado …» line. */
export async function loadRecruiterListAction(filters: MetricsFilters): Promise<MetricsResult<RecruiterList>> {
  return withToken(token => readRecruiterList(token, apiQuery(filters, mexicoToday())));
}

type ListInput = { filters: MetricsFilters; cursor?: string };
export async function listVacanciesAction({ filters, cursor }: ListInput): Promise<MetricsResult<VacancyPage>> {
  return withToken(async token => {
    const result = await listVacancies(token, apiQuery(filters, mexicoToday()), cursor);
    return result.ok ? result : toMetricsFailure(result);
  });
}
export async function listReassignmentsAction({ filters, cursor }: ListInput): Promise<MetricsResult<ReassignmentPage>> {
  return withToken(async token => {
    const result = await listReassignments(token, apiQuery(filters, mexicoToday()), cursor);
    return result.ok ? result : toMetricsFailure(result);
  });
}

export async function loadRecruiterAction({ userId, filters }: { userId: string; filters: MetricsFilters }): Promise<MetricsResult<RecruiterDetail>> {
  return withToken(async token => {
    const result = await getRecruiter(token, userId, apiQuery(filters, mexicoToday()));
    return result.ok ? result : toMetricsFailure(result);
  });
}

export type AuditedReport = "deliveries" | "placements";
export type AuditedDetail = { report: "deliveries"; items: DeliveriesDetail["items"] } | { report: "placements"; items: PlacementsDetail["items"] };
/**
 * Candidate names only after the API recorded the read; any failure answers without names (fail closed). The period is
 * the one the summary reads (the URL one when valid, else the default).
 */
export async function loadAuditedDetailAction({ report, draftId, period }: { report: AuditedReport; draftId: string; period: Pick<MetricsFilters, "from" | "to"> }): Promise<MetricsResult<AuditedDetail>> {
  return withToken(async token => {
    const applied = effectivePeriod(period, mexicoToday());
    if (report === "deliveries") {
      const result = await getDeliveries(token, draftId, applied);
      return result.ok ? { ok: true, data: { report, items: result.data.items } } : toMetricsFailure(result);
    }
    const result = await getPlacements(token, draftId, applied);
    return result.ok ? { ok: true, data: { report, items: result.data.items } } : toMetricsFailure(result);
  });
}

/** Opaque cursors are short; anything longer than this never travels. */
const MAX_CURSOR_LENGTH = 2048;
const validCursor = (cursor: unknown) => cursor === undefined || (typeof cursor === "string" && cursor.length > 0 && cursor.length <= MAX_CURSOR_LENGTH);
/**
 * v2 §5: one page of the detail list. The page's query is validated again here (per kind, unknown keys dropped), so
 * only a well-formed query reaches the API; an unknown kind answers not found without a request.
 */
export async function loadDetailAction({ kind, query, cursor }: { kind: string; query: Record<string, string>; cursor?: string }): Promise<MetricsResult<DetailPage>> {
  return withToken(async token => {
    let state: ReturnType<typeof parseDetail> = null;
    try { state = parseDetail(new URLSearchParams({ ...query, kind })); } catch { state = null; }
    if (!state || !isListKind(state.kind) || !validCursor(cursor)) return toMetricsFailure(invalidRequest);
    const result = await listDetail(token, state.kind, detailApiQuery(state, mexicoToday()), cursor);
    return result.ok ? result : toMetricsFailure(result);
  });
}

const plain = (query: Record<string, string | undefined>) => new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
/**
 * process-report-v1 §2. When nobody chose a process it is the one with more people, so the page opens in a real process and not in
 * a mixture of all of them; the answer says which one it is. Both readings come from the same snapshot.
 */
export async function loadProcessAction(filters: ProcessFilters): Promise<MetricsResult<ShownReport>> {
  return withToken(async token => {
    const asked = parseProcess(plain(filters)), today = mexicoToday();
    const first = await getProcess(token, processQuery(asked, today));
    if (!first.ok) return toMetricsFailure(first);
    if (asked.template) return { ok: true, data: { report: first.data, template: asked.template } };
    const [main] = first.data.processes;
    if (!main) return { ok: true, data: { report: first.data, template: EVERY_PROCESS } };
    const template = main.template_id ?? WITHOUT_TEMPLATE;
    const report = await getProcess(token, processQuery({ ...asked, template }, today));
    return report.ok ? { ok: true, data: { report: report.data, template } } : toMetricsFailure(report);
  });
}

export type DeliveryPerson = { user_id: string; deliveries: number; median_business_days: number };

/** delivery-time-v1 §2: how long the team takes to deliver; twelve months when nobody chose dates. */
export async function loadDeliveryTimeAction(filters: DeliveryFilters): Promise<MetricsResult<DeliveryTime>> {
  return withToken(async token => {
    const result = await getDeliveryTime(token, deliveryQuery(parseDelivery(plain(filters)), mexicoToday()));
    return result.ok ? result : toMetricsFailure(result);
  });
}

/** clients-report-v1 §2: who asks for vacancies; twelve months when nobody chose dates. */
export async function loadClientsReportAction(filters: ClientsFilters): Promise<MetricsResult<ClientsReport>> {
  return withToken(async token => {
    const result = await getClientsReport(token, clientsQuery(parseClients(plain(filters)), mexicoToday()));
    return result.ok ? result : toMetricsFailure(result);
  });
}

/** S6: only the per-person delivery figures, for the recruiters section; explicit from/to avoids the 12-month default. */
export async function loadDeliveryPeopleAction(filters: MetricsFilters): Promise<MetricsResult<DeliveryPerson[]>> {
  return withToken(async token => {
    const result = await getDeliveryTime(token, apiQuery(filters, mexicoToday()));
    if (!result.ok) return toMetricsFailure(result);
    return { ok: true, data: result.data.people.map(p => ({ user_id: p.person.user_id, deliveries: p.deliveries, median_business_days: p.median_business_days })) };
  });
}

/** §3: a page of the people of a column. `few`: only the first ones, for the card of the column. */
export async function loadProcessPeopleAction({ query, cursor, few }: { query: Record<string, string>; cursor?: string; few?: boolean }): Promise<MetricsResult<PeoplePage>> {
  return withToken(async token => {
    const state = parsePeople(plain(query));
    if (!state || !validCursor(cursor)) return toMetricsFailure(invalidRequest);
    const result = await listProcessPeople(token, peopleQuery(state, mexicoToday()), cursor, few ? 3 : undefined);
    return result.ok ? result : toMetricsFailure(result);
  });
}
