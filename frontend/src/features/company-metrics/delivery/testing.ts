import { draftId } from "../test-fixtures";
import type { Delivery, DeliveryTime } from "./model";

/** Three people and four deliveries: Lucía fast, Rafa slow and late, and one of both. */
export const LUCIA = "10000000-0000-4000-8000-0000000000a1", RAFA = "10000000-0000-4000-8000-0000000000a2";
export const TEMPLATE = "40000000-0000-4000-8000-000000000001";
const BIMBO = { kind: "client", id: "20000000-0000-4000-8000-000000000001", name: "Grupo Bimbo" } as const;
export const delivery = (index: number, over: Partial<Delivery> = {}): Delivery => ({
  vacancy: { draft_id: `${draftId.slice(0, -2)}${String(index).padStart(2, "0")}`, title: `Vacante ${index}`, kind: "original", root_draft_id: draftId, sequence: null }, requester: BIMBO, people: [LUCIA], template: { id: TEMPLATE, name: "Operativos" },
  area: "logistics_transport", level: "junior", published_at: "2026-10-01T18:00:00Z", first_at: "2026-10-05T18:00:00Z", delivered_at: `2026-${String(index + 6).padStart(2, "0")}-15T18:00:00Z`,
  business_days: 5, business_days_to_first: 2, stopped_business_days: 0, target: 3, business_days_late: null, ...over,
});
const person = (user_id: string, name: string) => ({ user_id, name, former_member: false });
export const deliveryTime = (over: Partial<DeliveryTime> = {}): DeliveryTime => ({
  definitions_version: "v2", period: { from: "2026-02-01", to: "2027-01-01", time_zone: "America/Mexico_City" }, as_of: "2027-01-01T20:00:00Z",
  total: { deliveries: 4, median_business_days: 7, median_business_days_to_first: 3, on_time: 3, stopped: 1, without_goal: 2 },
  trend: { recent: { from: "2026-10-04", to: "2027-01-01", deliveries: 4, median_business_days: 7 }, before: { from: "2026-07-06", to: "2026-10-03", deliveries: 5, median_business_days: 11 } },
  line: [{ date: "2026-08-15", median_business_days: 6 }, { date: "2026-10-15", median_business_days: 7 }],
  deliveries: [
    delivery(1), delivery(2, { business_days: 6, level: "", requester: null, template: null }), delivery(3, { business_days: 8, people: [LUCIA, RAFA], stopped_business_days: 2 }),
    delivery(4, { business_days: 20, business_days_to_first: 9, people: [RAFA], area: "technology_systems", business_days_late: 4 }),
  ],
  people: [
    { person: person(LUCIA, "Lucía Hernández"), deliveries: 5, median_business_days: 5, mostly: "logistics_transport", line: [{ date: "2026-08-15", median_business_days: 5 }, { date: "2026-10-15", median_business_days: 6 }] },
    { person: person(RAFA, "Rafa Reclutador"), deliveries: 2, median_business_days: 14, mostly: null, line: [] },
  ],
  kinds: {
    area: [{ id: "logistics_transport", name: "", deliveries: 3, median_business_days: 6 }, { id: "technology_systems", name: "", deliveries: 1, median_business_days: 20 }], level: [{ id: "", name: "", deliveries: 1, median_business_days: 6 }, { id: "junior", name: "", deliveries: 3, median_business_days: 8 }],
    template: [{ id: "", name: "", deliveries: 1, median_business_days: 6 }, { id: TEMPLATE, name: "Operativos", deliveries: 3, median_business_days: 8 }], requester: [{ id: BIMBO.id, name: BIMBO.name, deliveries: 3, median_business_days: 8 }],
  },
  pending: [
    { vacancy: { draft_id: `${draftId.slice(0, -2)}90`, title: "Ingeniero de datos" }, requester: BIMBO, people: [RAFA], published_at: "2026-12-08T18:00:00Z", business_days: 17, commitment_date: "2026-12-29", business_days_left: -3, delivered: 1, target: 3, stopped: false },
    { vacancy: { draft_id: `${draftId.slice(0, -2)}91`, title: null }, requester: null, people: [], published_at: "2026-12-30T18:00:00Z", business_days: 2, commitment_date: "2027-01-04", business_days_left: 1, delivered: 0, target: 1, stopped: true },
  ],
  names: [person(LUCIA, "Lucía Hernández"), person(RAFA, "Rafa Reclutador")], choices: { processes: [{ template_id: null, name: "" }, { template_id: TEMPLATE, name: "Operativos" }] }, ...over,
});
