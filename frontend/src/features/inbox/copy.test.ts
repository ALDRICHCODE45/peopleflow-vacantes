import { approvalItem } from "./testing";
import { describe, expect, it, vi } from "vitest";
import { dateOf, detailOf, moments, rowOf, soon, titleOf } from "./copy";
import { inboxItemSchema } from "./model";
import { candidate, inboxItem, interviewItem, invited } from "./testing";

const zone = "America/Mexico_City";
const now = new Date("2027-01-04T18:00:00Z");
const laura = inboxItem().contacts[0], roberto = { ...laura, contact_id: "66666666-6666-4666-8666-666666666666", full_name: "Roberto Salinas" };
const three = [candidate(1, "Ana Beltrán"), candidate(2, "Jorge Luis Medina Paz"), candidate(3, "Mariana Torres")];

describe("what an item says", () => {
  it.each([
    [inboxItem(), "Laura pregunta por Ana Sofía", "¿Puede viajar a Saltillo?"],
    [inboxItem({ kind: "to_move", text: null }), "Te toca mover a Ana Sofía", "Le interesa a Laura."],
    [inboxItem({ kind: "declined", text: "Busco otro perfil", reason_code: "wrong_profile" }), "Laura prefiere no avanzar con Ana Sofía", "El perfil no es lo que busca. «Busco otro perfil»"],
    [inboxItem({ kind: "declined", text: null }), "Laura prefiere no avanzar con Ana Sofía", "No dijo el motivo."],
    [inboxItem({ kind: "undelivered", contact_name: null }), "A Laura no le llegó tu envío", "Enviaste a Ana Sofía. Confirma su correo."],
    [inboxItem({ kind: "undelivered", contacts: [laura, roberto] }), "A Laura y Roberto no les llegó tu envío", "Enviaste a Ana Sofía. Confirma su correo."],
    [inboxItem({ kind: "overdue", late: true, candidates: three, candidates_total: 3 }), "Laura no ha respondido", "Esperas respuesta por Ana, Jorge Luis y Mariana."],
    [inboxItem({ kind: "waiting", contacts: [laura, roberto], candidates: three, candidates_total: 12 }), "Laura y Roberto no han abierto tu envío", "Enviaste a Ana, Jorge Luis y 10 más."],
    [inboxItem({ kind: "waiting", contacts: [{ ...laura, opened_at: "2027-01-04T16:00:00Z" }, roberto] }), "Laura ya vio a Ana Sofía", "Todavía no responde."],
    [inboxItem({ kind: "stalled", late: true, candidates: [candidate(1, "Ana Beltrán", 8)], stage: { id: laura.contact_id, name: "Screening" } }), "Ana lleva 8 días hábiles en Screening", "Decide si avanza o no."],
    [inboxItem({ kind: "stalled", late: true, candidates: [candidate(1, "Ana Beltrán", 12), candidate(2, "Mariana Torres", 7)], candidates_total: 2, stage: { id: laura.contact_id, name: "Screening" } }), "2 candidatos sin moverse en Screening", "Ana y Mariana. El que más, 12 días hábiles."],
  ])("%#", (item, title, detail) => {
    expect(titleOf(item)).toBe(title);
    expect(detailOf(item)).toBe(detail);
  });

  it("tells who solved it and what happened", () => {
    const done = (result: "answered" | "advanced" | "moved" | "discarded", by_name: string | null) => inboxItem({ done: { at: now.toISOString(), by_name, result } });
    expect([titleOf(done("answered", "Daniela Ríos")), detailOf(done("answered", "Daniela Ríos"))]).toEqual(["Laura ya tiene respuesta sobre Ana Sofía", "Contestó Daniela."]);
    expect([titleOf(done("advanced", null)), detailOf(done("advanced", null))]).toEqual(["Laura aprobó a Ana Sofía", "Pasó en automático a Entrevista con el cliente."]);
    const back = (more: object) => inboxItem({ kind: "declined", text: null, reason_code: null, done: { at: now.toISOString(), by_name: null, result: "returned" }, ...more });
    expect([titleOf(back({})), detailOf(back({})), rowOf(back({})).subject]).toEqual(["Laura prefirió no avanzar con Ana Sofía", "Regresó en automático a Entrevista con el cliente.", "Prefirió no avanzar con Ana Sofía"]);
    expect(detailOf(back({ text: "Busco WMS", reason_code: "wrong_profile" }))).toBe("Regresó en automático a Entrevista con el cliente. El perfil no es lo que busca. «Busco WMS»");
    expect(detailOf(done("moved", "Daniela Ríos"))).toBe("Ahora en Entrevista con el cliente. El cambio fue de Daniela.");
    expect(detailOf(done("discarded", "Daniela Ríos"))).toBe("La decisión fue de Daniela.");
  });

  it("dates each one by what matters in it", () => {
    expect(dateOf(inboxItem(), zone, now)).toMatch(/^Hoy, 10:39/);
    expect(dateOf(inboxItem({ kind: "overdue", at: "2027-01-02T00:00:00Z" }), zone, now)).toBe("Venció el 1 de enero");
    expect(dateOf(inboxItem({ kind: "waiting", due_at: "2027-01-09T00:00:00Z" }), zone, now)).toBe("Hasta el viernes 8 de enero");
    expect(dateOf(inboxItem({ snoozed_until: "2027-01-05T15:00:00Z" }), zone, now)).toMatch(/^Vuelve mañana a las 9:00/);
    expect(soon("2027-01-11T15:00:00Z", zone, now)).toBe("el lunes 11 de enero");
  });
});

describe("when a postponed item comes back", () => {
  const at = (iso: string) => moments(new Date(iso)).map(moment => [moment.label, moment.at.getDate(), moment.at.getHours()]);
  it("offers later today, tomorrow and Monday at nine", () => expect(at("2027-01-06T10:20:00")).toEqual([["Más tarde", 6, 13], ["Mañana", 7, 9], ["El lunes", 11, 9]]));
  it("has no later today in the evening", () => expect(at("2027-01-06T18:20:00")).toEqual([["Mañana", 7, 9], ["El lunes", 11, 9]]));
  it("does not offer the same Monday twice on a Sunday", () => expect(at("2027-01-10T18:20:00")).toEqual([["Mañana", 11, 9]]));
  it("offers next Monday on a Monday", () => expect(at("2027-01-04T18:20:00")).toEqual([["Mañana", 5, 9], ["El lunes", 11, 9]]));
});

it("takes only ids that fit in the address as they are", () => {
  const id = inboxItemSchema.shape.id;
  for (const good of [`question:${laura.contact_id}`, `stalled:${laura.contact_id}:${roberto.contact_id}`, `to_move:${laura.contact_id}`]) expect(id.safeParse(good).success).toBe(true);
  for (const bad of ["", "question:", "question:../x", "question:1/snooze", `question:${laura.contact_id}?x`]) expect(id.safeParse(bad).success).toBe(false);
});

it.each([
  ["interview_how", {}, "¿Cómo fue la entrevista de Paola?", "¿Cómo fue su entrevista?", "Fue hoy a las 10:30, con Laura."],
  ["interview_declined", { guests: [invited("Paola Garza Ruiz", "candidate", "declined", { note: "Viajo." })] }, "Paola no puede hoy", "No puede hoy a las 10:30", "«Viajo.»"],
  ["interview_declined", { guests: [invited("Paola Garza Ruiz", "candidate"), invited("Laura Méndez", "contact", "declined")] }, "Laura no puede ir a la entrevista de Paola", "Laura no puede hoy a las 10:30", "Es hoy a las 10:30, con Laura."],
  ["interview_unconfirmed", { starts_at: "2027-01-08T16:30:00Z", guests: [invited("Paola Garza Ruiz", "candidate", "pending"), invited("Daniela Ríos", "member", "pending", { me: true })] }, "Paola no ha confirmado su entrevista", "No ha confirmado su entrevista", "Es mañana a las 10:30."],
  ["interview_unconfirmed", { starts_at: "2027-01-08T16:30:00Z", guests: [invited("Paola Garza Ruiz", "candidate", "pending"), invited("Laura Méndez", "contact", "pending")] }, "Faltan 2 por confirmar la entrevista de Paola", "Faltan 2 por confirmar", "Es mañana a las 10:30."],
  ["interview_no_link", { starts_at: "2027-01-08T16:30:00Z" }, "Falta el enlace de la entrevista de Paola", "Falta el enlace de su entrevista", "Es mañana a las 10:30, con Laura."],
  ["interview_left", { starts_at: "2027-01-12T16:30:00Z", guests: [invited("Paola Garza Ruiz", "candidate")] }, "Paola ya no sigue, y su entrevista sigue en pie", "Ya no sigue, y su entrevista sigue en pie", "Es el martes 12 a las 10:30, contigo."],
  ["interview_left", { starts_at: "2027-01-12T16:30:00Z", process_finished: true }, "La vacante ya cerró, y la entrevista de Paola sigue en pie", "La vacante cerró, y su entrevista sigue en pie", "Es el martes 12 a las 10:30, con Laura."],
  ["interview_next", { starts_at: "2027-01-06T16:30:00Z" }, "¿Qué sigue con Paola?", "Decide qué sigue", "Su entrevista fue ayer a las 10:30."],
] as const)("says what an interview asks for: %s", (kind, over, title, subject, words) => {
  vi.useFakeTimers({ now: new Date("2027-01-07T19:00:00Z") });
  try {
    const item = interviewItem(kind, over as never);
    expect(titleOf(item)).toBe(title);
    expect(rowOf(item)).toEqual({ who: "Paola Garza Ruiz", subject, words });
  } finally { vi.useRealTimers(); }
});

it("tells in «Hechos» how each interview went", () => {
  const item = (result: "took_place" | "no_show" | "to_reschedule") => rowOf(interviewItem("interview_how", {}, { done: { at: "2027-01-07T18:00:00Z", by_name: "Daniela Ríos", result } }));
  expect([item("took_place"), item("no_show"), item("to_reschedule")].map(row => row.subject)).toEqual(["Su entrevista se hizo", "Alguien no llegó a su entrevista", "Su entrevista se cambió de fecha"]);
  expect(item("took_place").words).toContain("Lo anotó Daniela.");
});

it.each([
  ["approval", { text: "Llevó un almacén con SAP" }, "¿Avanza Mariana?", "Rafa Ortega", "Te pide el visto bueno de Mariana", "«Llevó un almacén con SAP»"],
  ["approval", {}, "¿Avanza Mariana?", "Rafa Ortega", "Te pide el visto bueno de Mariana", "Tienes hasta el miércoles 6 de enero."],
  ["approval", { text: "Llevó un almacén con SAP", approval: { id: "a", asked: true } }, "¿Avanza Mariana?", "Rafa Ortega", "No ha respondido sobre Mariana", "Preguntaste algo y todavía no te responden."],
  ["approval_waiting", {}, "Carlos no ha contestado por Mariana", "Carlos Ruiz", "No ha contestado por Mariana", "Tiene hasta el miércoles 6 de enero."],
  ["approval_waiting", { contact_name: null }, "Los dueños no han contestado por Mariana", "Los dueños", "No han contestado por Mariana", "Tienen hasta el miércoles 6 de enero."],
  ["approval_waiting", { late: true }, "Carlos no ha contestado por Mariana", "Carlos Ruiz", "No ha contestado por Mariana", "Ya se pasó de tiempo. También le aparece al dueño."],
  ["team_declined", { reason_code: "wrong_profile", text: "Busco WMS" }, "Carlos dice que Mariana no avanza", "Carlos Ruiz", "Dice que Mariana no avanza", "El perfil no es lo que buscamos. «Busco WMS»"],
  ["team_declined", {}, "Carlos dice que Mariana no avanza", "Carlos Ruiz", "Dice que Mariana no avanza", "No dijo el motivo."],
  ["team_approved", {}, "Te toca mover a Mariana", "Carlos Ruiz", "Aprobó a Mariana. Te toca a ti", "Carlos dio el visto bueno."],
] as const)("says what an approval of the team asks for: %s %o", (kind, over, title, who, subject, words) => {
  const item = approvalItem(kind, over);
  expect(titleOf(item)).toBe(title);
  expect(rowOf(item)).toEqual({ who, subject, words });
});

it("says what a question from the approver asks for", () => {
  const item = approvalItem("approval_question", { contact_name: "Olga Duarte", text: "¿Puede viajar a Saltillo?" });
  expect(titleOf(item)).toBe("Olga pregunta por Mariana");
  expect(detailOf(item)).toBe("«¿Puede viajar a Saltillo?»");
  expect(rowOf(item)).toEqual({ who: "Olga Duarte", subject: "Pregunta por Mariana", words: "«¿Puede viajar a Saltillo?»" });
});

it("tells whoever answered what they said", () => {
  const said = (result: "approved" | "rejected", over = {}) => approvalItem("approval", { done: { at: "2027-01-05T18:00:00Z", by_name: "Carlos Ruiz", result }, ...over });
  expect([titleOf(said("approved")), titleOf(said("rejected"))]).toEqual(["Le diste el visto bueno a Mariana", "Dijiste que Mariana no avanza"]);
  expect(rowOf(said("rejected", { reason_code: "other", text: "Vive lejos" }))).toEqual({ who: "Mariana Torres Vega", subject: "Dijiste que no avanza", words: "Otro motivo. «Vive lejos»" });
});
