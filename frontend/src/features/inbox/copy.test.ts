import { describe, expect, it } from "vitest";
import { dateOf, detailOf, moments, soon, titleOf } from "./copy";
import { inboxItemSchema } from "./model";
import { candidate, inboxItem } from "./testing";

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
