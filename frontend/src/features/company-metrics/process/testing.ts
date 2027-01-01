import type { PeoplePage, PersonRow, ProcessColumn, ProcessPieces, ProcessReport } from "./model";

/** A process for the tests: nothing configured in it, unless the test says so. */
export const TEMPLATE = "40000000-0000-4000-8000-000000000001";
export const VACANCY = "30000000-0000-4000-8000-000000000001";
const CLIENT = { kind: "client", id: "20000000-0000-4000-8000-000000000001", name: "Grupo Bimbo" } as const;
export const keyOf = (index: number) => `c_${String(index).padStart(16, "0")}`;
const envelope = { definitions_version: "v2", period: { from: "2026-10-04", to: "2027-01-01", time_zone: "America/Mexico_City" }, as_of: "2027-01-01T20:00:00Z" };

export const pieces = (over: Partial<ProcessPieces> = {}): ProcessPieces => ({ interviews: null, client: null, team: null, automations: [], tests: null, requirements: null, notices: null, ...over });
export const column = (over: Partial<ProcessColumn> = {}): ProcessColumn => ({
  key: keyOf(1), name: "Entrevista", kind: "custom", retired: false, vacancies: 9, limit: { min: 4, max: 4 },
  arrived: 74, moved_on: 46, moved_back: 0, left: 19, here: 9, ended: 0, hired: 0, came_back: 0, here_now: 12, stalled: 0,
  median_business_days: 3, over_limit: 0, days: [], reasons: [], steps: [], pieces: pieces(), processes: [], ...over,
});
export const interviews = { configured: true, with: "recruiter", scheduled: 63, took_place: 55, no_show: 5, to_reschedule: 0, upcoming: 3, unrecorded: 0, cancelled: 0, median_business_days_to_schedule: 4 } as const;
/** Nuevos, Entrevista and Placement, with the figures of the drawing. */
export const report = (over: Partial<ProcessReport> = {}): ProcessReport => ({
  ...envelope,
  processes: [
    { template_id: TEMPLATE, name: "Mandos medios", vacancies: 9, people: 212, hired: 8, median_business_days_to_hire: 27, slowest: { key: keyOf(2), name: "Entrevista", median_business_days: 6, limit: 4 } },
    { template_id: null, name: "", vacancies: 3, people: 41, hired: 2, median_business_days_to_hire: 21, slowest: null },
  ],
  choices: { processes: [{ template_id: null, name: "" }, { template_id: TEMPLATE, name: "Mandos medios" }], vacancies: [{ id: VACANCY, title: "Jefe de almacén", requester: CLIENT, open: true }] },
  total: { vacancies: 9, people: 212, hired: 8, median_business_days_to_hire: 27, slowest: { key: keyOf(2), name: "Entrevista", median_business_days: 6, limit: 4 } },
  columns: [
    column({ key: keyOf(1), name: "Nuevos", kind: "new", limit: { min: 3, max: 3 }, arrived: 212, moved_on: 118, left: 81, here: 13, here_now: 13, stalled: 1, median_business_days: 2, over_limit: 26 }),
    column({
      key: keyOf(2), name: "Entrevista", stalled: 6, median_business_days: 6, over_limit: 42,
      days: [{ days: 0, people: 3 }, { days: 1, people: 5 }, { days: 2, people: 0 }, { days: 3, people: 15 }, { days: 4, people: 42 }],
      reasons: [{ group: "recruiter", key: "profile_mismatch", people: 11 }, { group: "recruiter", key: "salary_expectation", people: 8 }],
      steps: [{ name: "Por agendar", people: 74, median_business_days: 4 }, { name: "Por decidir", people: 55, median_business_days: 1 }], pieces: pieces({ interviews }),
    }),
    column({ key: keyOf(3), name: "Placement", kind: "placement", limit: { min: 0, max: 0 }, arrived: 8, moved_on: 0, left: 0, here: 0, hired: 8, here_now: 8, median_business_days: null }),
  ],
  ...over,
});

export const person = (over: Partial<PersonRow> = {}): PersonRow => ({
  participation_id: "50000000-0000-4000-8000-000000000001", candidate: { id: "60000000-0000-4000-8000-000000000001", full_name: "Óscar Jiménez" },
  vacancy: { draft_id: VACANCY, title: "Jefe de almacén", kind: "original", root_draft_id: VACANCY, sequence: null }, requester: CLIENT,
  arrived_at: "2026-12-16T16:00:00Z", left_at: null, business_days: 11, too_long: true, outcome: "here", to: null, reason: null, step: "Por decidir", came_back: false, ...over,
});
export const peoplePage = (items: PersonRow[] = [person()], over: Partial<PeoplePage> = {}): PeoplePage => ({
  ...envelope, total: 74, facets: { what: { all: 74, moved_on: 46, moved_back: 0, left: 19, here: 9, ended: 0, hired: 0, over_limit: 42, here_now: 12, stalled: 6 } },
  applied_filters: { column: { key: keyOf(2), name: "Entrevista", kind: "custom", limit: { min: 4, max: 4 } } }, items, next_cursor: null, ...over,
});
