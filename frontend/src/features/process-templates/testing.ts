import type { Column, ColumnKey, Definition, Purpose, Template } from "./definition";

/** The two ready ones, as the API makes them. */
const column = (key: ColumnKey, name: string, purpose: Purpose | null = null): Column => ({ key, name, purpose, checklist: false, psychometric: false, max_days: null });
const system = [column("new", "Nuevos"), column("screening", "Screening"), column("screening_ok", "Screening OK"), column("in_process", "En proceso"), column("placement", "Placement")];

export const direct: Definition = {
  schema_version: 1, columns: system, delivered_in: "in_process", checklist: [], questions: [], delivery: null,
  client: { cv: true, requirements: true, days: 7, auto_advance: true, message: null }, interview: { minutes: 45, mode: "video", message: null },
};
export const approval: Definition = {
  ...direct, delivered_in: "own_2", delivery: { candidates: 3, business_days: 5 }, client: { ...direct.client, days: 3 },
  columns: system.with(3, { ...system[3], steps: ["Oferta", "Fecha de ingreso", "Primer día"] }).toSpliced(3, 0, column("own_1", "Validación interna", "internal_validation"), column("own_2", "Visto bueno del cliente", "client_approval"), column("own_3", "Entrevista con el cliente", "client_interview")),
};

export const withColumnInterview: Definition = {
  ...direct,
  columns: system.map(c => c.key === "screening" ? { ...c, interview: { with: "recruiter" as const, minutes: 20, mode: "phone" as const, message: null } } : c),
};

export const template = (id: number, over: Partial<Template> = {}): Template => ({
  id: `aaaaaaaa-0000-4000-8000-${String(id).padStart(12, "0")}`, name: `Plantilla ${id}`, version: 1, definition: direct, updated_at: "2026-12-28T12:00:00Z", company_default: false, clients: [], ...over,
});
