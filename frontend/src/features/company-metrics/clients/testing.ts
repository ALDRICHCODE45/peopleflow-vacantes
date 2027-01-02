import type { ClientFigure, ClientsReport } from "./model";

/** Bimbo asks for the most, Marea for less and less, and an area of the company that was sent nobody. */
export const BIMBO = "20000000-0000-4000-8000-000000000001", MAREA = "20000000-0000-4000-8000-000000000002", RRHH = "20000000-0000-4000-8000-000000000003", TEMPLATE = "40000000-0000-4000-8000-000000000001";
const draft = (index: number) => `30000000-0000-4000-8000-0000000000${String(index).padStart(2, "0")}`;
export const vacancy = (index: number, over: Partial<ClientFigure["vacancies"][number]> = {}): ClientFigure["vacancies"][number] =>
  ({ vacancy: { draft_id: draft(index), title: `Vacante ${index}` }, published_at: "2026-10-05T18:00:00Z", ended_at: null, state: "open", asked: true, ...over });
export const figure = (id: string, name: string, over: Partial<ClientFigure> = {}): ClientFigure => ({
  requester: { kind: "client", id, name }, asked: 2, seats: 3, filled: 1, open: 1, closed: 0, open_now: 1, replacements: 0, recent: 2, before: 2, areas: ["logistics_transport"],
  delivery: { deliveries: 0, median_business_days: null, on_time: 0 }, answers: null, hired: 0, left: 0, vacancies: [vacancy(1)], ...over,
});
export const clientsReport = (over: Partial<ClientsReport> = {}): ClientsReport => ({
  definitions_version: "v2", period: { from: "2026-02-01", to: "2027-01-01", time_zone: "America/Mexico_City" }, as_of: "2027-01-01T20:00:00Z",
  total: { asked: 9, seats: 14, answers: 8, median_business_days_to_answer: 2, median_business_days_to_deliver: 10 },
  stretches: { recent: { from: "2026-10-04", to: "2027-01-01" }, before: { from: "2026-07-06", to: "2026-10-03" } },
  clients: [
    figure(BIMBO, "Grupo Bimbo", { asked: 6, seats: 9, filled: 3, open: 2, closed: 1, open_now: 3, replacements: 1, recent: 5, before: 1, areas: ["logistics_transport", "technology_systems", "design"],
      delivery: { deliveries: 4, median_business_days: 14, on_time: 3 }, hired: 5, left: 1, vacancies: [vacancy(1), vacancy(2, { state: "filled", ended_at: "2026-11-05T18:00:00Z" })],
      answers: { total: 5, yes: 3, median_business_days: 2, waiting: 2, days: [{ business_days: 1, answers: 2 }, { business_days: 2, answers: 3 }], reasons: [{ reason: "wrong_profile", answers: 2 }] } }),
    figure(MAREA, "Hotel Marea", { recent: 0, before: 3, answers: { total: 3, yes: 0, median_business_days: 6, waiting: 0, days: [{ business_days: 6, answers: 3 }], reasons: [{ reason: "wrong_profile", answers: 1 }, { reason: "other", answers: 2 }] } }),
    figure(RRHH, "RR. HH.", { requester: { kind: "internal_area", id: RRHH, name: "RR. HH." }, asked: 1, seats: 2 }),
  ],
  waiting: [
    { vacancy: { draft_id: draft(1), title: "Jefa de turno" }, requester: { kind: "client", id: BIMBO, name: "Grupo Bimbo" }, candidates: 2, since: "2026-12-20T18:00:00Z", business_days: 7 },
    { vacancy: { draft_id: draft(2), title: null }, requester: { kind: "client", id: MAREA, name: "Hotel Marea" }, candidates: 1, since: "2027-01-01T18:00:00Z", business_days: 0 },
  ],
  choices: { processes: [{ template_id: TEMPLATE, name: "Operativos" }, { template_id: null, name: "" }] }, ...over,
});
