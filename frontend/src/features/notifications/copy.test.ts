import { describe, expect, it } from "vitest";
import {
  activeFiltersLabel, bellBadge, bellLabel, dayKey, dayLabel, describeNotification, FILTER_GROUPS, filterGroupCount, filterSummary,
  filterTypes, inboxSummary, jobsShownNote, jobTitle, markedAllStatus, noResultsDescription, notificationTarget, participationHref,
  sampleToggleLabel, showResultsLabel,
} from "./copy";
import { NOTIFICATION_TYPES, type NotificationGroup } from "./model";
import { anaParticipation, applicationsGroup, candidateGroup, carmenId, clientAnsweredGroup, clientQuestionGroup, jobId, luisParticipation, olgaId, overdueGroup, reassignedGroup } from "./test-fixtures";

// 2026-11-26 14:00 in Mexico City.
const now = new Date("2026-11-26T20:00:00Z");
const olga = { user_id: olgaId, name: "Olga Owner" };
const carmen = { user_id: carmenId, name: "Carmen Colleague" };
const p3 = "70000000-0000-4000-8000-000000000003";

/** A group of one of `type`, on the «Analista de nómina» vacancy. */
function single(type: string, payload: Record<string, unknown> = {}, overrides: Partial<NotificationGroup> = {}): NotificationGroup {
  return overdueGroup({
    type, urgency: "normal", count: 1, sample: [], link: { kind: "vacancy", job_id: jobId },
    latest: { id: "n1", created_at: "2026-11-26T18:00:00Z", actor: olga, payload },
    ...overrides,
  });
}
const copy = (group: NotificationGroup) => describeNotification(group, now);

describe("application_received", () => {
  it("one application names the vacancy and the candidate", () => {
    const c = copy(applicationsGroup({ count: 1, sample: [{ participation_id: anaParticipation, name: "Ana López" }] }));
    expect(c.title).toBe("Nueva postulación en Analista de nómina");
    expect(c.subtitle).toBe("Ana López");
    expect(c).toMatchObject({ icon: "application", tone: "primary", urgency: null });
  });

  it("a group counts them and lists the first names with the rest as «y N más»", () => {
    const c = copy(applicationsGroup({
      count: 5,
      sample: [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: "Luis Pérez" }, { participation_id: p3, name: "Eva Ruiz" }],
    }));
    expect(c.title).toBe("5 postulaciones nuevas en Analista de nómina");
    expect(c.subtitle).toBe("Ana López, Luis Pérez y 3 más");
  });

  it("when the sample covers the group every name is listed", () => {
    expect(copy(applicationsGroup({ count: 2 })).subtitle).toBe("Ana López y Candidato");
    expect(copy(applicationsGroup({
      count: 3,
      sample: [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: "Luis Pérez" }, { participation_id: p3, name: "Eva Ruiz" }],
    })).subtitle).toBe("Ana López, Luis Pérez y Eva Ruiz");
  });

  it("a missing vacancy title or empty sample degrades without failing", () => {
    const c = copy(applicationsGroup({ job: null, sample: [] }));
    expect(c.title).toBe("5 postulaciones nuevas en una vacante");
    expect(c.subtitle).toBeNull();
  });
});

describe("delivery deadlines", () => {
  it("due soon says today or tomorrow from the commitment date in Mexico City", () => {
    const today = copy(single("delivery_due_soon", { commitment_date: "2026-11-26" }, { urgency: "due_soon" }));
    expect(today.title).toBe("La entrega de Analista de nómina vence hoy");
    expect(today.subtitle).toBe("Fecha compromiso: jueves 26 de noviembre");
    expect(today.urgency).toEqual({ label: "Vence hoy", variant: "review" });
    expect(today).toMatchObject({ icon: "due-soon", tone: "review" });

    const tomorrow = copy(single("delivery_due_soon", { commitment_date: "2026-11-27" }, { urgency: "due_soon" }));
    expect(tomorrow.title).toBe("La entrega de Analista de nómina vence mañana");
    expect(tomorrow.urgency).toEqual({ label: "Vence mañana", variant: "review" });
  });

  it("uses the Mexico City date, not UTC, near midnight", () => {
    // 2026-11-27 03:00 UTC is still the 26th in Mexico City.
    const c = describeNotification(single("delivery_due_soon", { commitment_date: "2026-11-27" }, { urgency: "due_soon" }), new Date("2026-11-27T03:00:00Z"));
    expect(c.title).toBe("La entrega de Analista de nómina vence mañana");
  });

  it("overdue says it is overdue with the long commitment date", () => {
    const c = copy(overdueGroup());
    expect(c.title).toBe("La entrega de Analista de nómina está vencida");
    expect(c.subtitle).toBe("Fecha compromiso: miércoles 25 de noviembre");
    expect(c.urgency).toEqual({ label: "Vencida", variant: "danger" });
    expect(c).toMatchObject({ icon: "overdue", tone: "danger" });
  });

  it("a date from another year carries the year; a missing date drops the subtitle", () => {
    expect(copy(overdueGroup({ latest: { ...overdueGroup().latest, payload: { commitment_date: "2025-12-30" } } })).subtitle)
      .toBe("Fecha compromiso: martes 30 de diciembre de 2025");
    expect(copy(overdueGroup({ latest: { ...overdueGroup().latest, payload: {} } })).subtitle).toBeNull();
  });
});

describe("assignment deadlines", () => {
  it("due soon names the function and the date", () => {
    const c = copy(single("assignment_deadline_due_soon", { function: "collaborator", commitment_date: "2026-11-27" }, { urgency: "due_soon" }));
    expect(c.title).toBe("Tu fecha límite en Analista de nómina es mañana");
    expect(c.subtitle).toBe("Como colaborador, tu entrega vence el viernes 27 de noviembre.");
    expect(c.urgency).toEqual({ label: "Vence mañana", variant: "review" });
  });

  it("overdue says it passed", () => {
    const c = copy(single("assignment_deadline_overdue", { function: "responsible", commitment_date: "2026-11-24" }, { urgency: "overdue" }));
    expect(c.title).toBe("Venció tu fecha límite en Analista de nómina");
    expect(c.subtitle).toBe("Tu entrega como responsable era el martes 24 de noviembre.");
    expect(c.urgency).toEqual({ label: "Vencida", variant: "danger" });
  });

  it("member function and a missing function both read naturally", () => {
    expect(copy(single("assignment_deadline_due_soon", { function: "member", commitment_date: "2026-11-26" })).subtitle)
      .toBe("Como integrante, tu entrega vence el jueves 26 de noviembre.");
    expect(copy(single("assignment_deadline_overdue", { commitment_date: "2026-11-24" })).subtitle)
      .toBe("Tu entrega era el martes 24 de noviembre.");
  });
});

describe("vacancy assignment and team", () => {
  it("assigned names the actor", () => {
    const c = copy(single("vacancy_assigned"));
    expect(c.title).toBe("Te asignaron Analista de nómina");
    expect(c.subtitle).toBe("Olga Owner te hizo responsable.");
    expect(c).toMatchObject({ icon: "assignment", tone: "info" });
  });

  it("reassigned names the actor, the previous responsible and the reason", () => {
    const c = copy(reassignedGroup());
    expect(c.title).toBe("Ahora eres responsable de Ejecutivo de ventas");
    expect(c.subtitle).toBe("Olga Owner te la reasignó desde Carmen Colleague. Motivo: carga de trabajo.");
  });

  it("reassigned without a previous user or reason keeps only what is known", () => {
    const c = copy(reassignedGroup({ from_user: undefined, latest: { ...reassignedGroup().latest, actor: null, payload: {} } }));
    expect(c.subtitle).toBe("Alguien te la reasignó.");
  });

  it("unassigned names who took it and why", () => {
    const c = copy(single("vacancy_unassigned", { reason: "recruiter_departure" }, { to_user: carmen, link: null }));
    expect(c.title).toBe("Ya no eres responsable de Analista de nómina");
    expect(c.subtitle).toBe("Olga Owner reasignó la vacante a Carmen Colleague. Motivo: salida del reclutador.");
  });

  it("every reason has wording", () => {
    const reasons = { workload: "carga de trabajo", recruiter_departure: "salida del reclutador", performance: "desempeño", client_request: "solicitud del cliente", other: "otro motivo" };
    for (const [reason, text] of Object.entries(reasons)) {
      expect(copy(single("vacancy_unassigned", { reason }, { to_user: carmen })).subtitle).toContain(`Motivo: ${text}.`);
    }
  });

  it("team added names the function", () => {
    const c = copy(single("vacancy_team_added", { function: "member" }));
    expect(c.title).toBe("Te agregaron al equipo de Analista de nómina");
    expect(c.subtitle).toBe("Como integrante.");
    expect(c).toMatchObject({ icon: "team", tone: "info" });
    expect(copy(single("vacancy_team_added")).subtitle).toBeNull();
  });

  it("a missing actor or vacancy title has a fallback", () => {
    const c = copy(single("vacancy_assigned", {}, { job: null, latest: { id: "n", created_at: "2026-11-26T18:00:00Z", actor: { user_id: olgaId, name: null }, payload: {} } }));
    expect(c.title).toBe("Te asignaron una vacante");
    expect(c.subtitle).toBe("Alguien te hizo responsable.");
  });
});

describe("psychometric tests", () => {
  const two = [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: "Luis Pérez" }];

  it("completed: one names the candidate, a group counts them", () => {
    const one = copy(single("psychometric_completed", {}, { sample: [two[0]] }));
    expect(one.title).toBe("Ana López completó su prueba psicométrica");
    expect(one.subtitle).toBe("Analista de nómina");
    expect(one).toMatchObject({ icon: "psychometric-done", tone: "success" });
    const many = copy(single("psychometric_completed", {}, { count: 2, sample: two }));
    expect(many.title).toBe("2 pruebas psicométricas completadas en Analista de nómina");
    expect(many.subtitle).toBe("Ana López y Luis Pérez");
  });

  it("pending: one names the candidate, a group counts them", () => {
    const one = copy(single("psychometric_pending", {}, { sample: [{ participation_id: anaParticipation, name: null }] }));
    expect(one.title).toBe("Prueba psicométrica pendiente de Candidato");
    expect(one).toMatchObject({ icon: "psychometric-pending", tone: "muted" });
    const many = copy(single("psychometric_pending", {}, { count: 4, sample: two }));
    expect(many.title).toBe("4 pruebas psicométricas pendientes en Analista de nómina");
    expect(many.subtitle).toBe("Ana López, Luis Pérez y 2 más");
  });
});

describe("generic types", () => {
  it("an unknown type renders a generic notification", () => {
    expect(copy(single("something_new"))).toEqual({ title: "Nueva notificación", subtitle: null, icon: "generic", tone: "muted", urgency: null });
  });

  it("every stage-1 type has a non-empty title", () => {
    for (const type of NOTIFICATION_TYPES) expect(copy(single(type, { commitment_date: "2026-11-26" })).title).not.toBe("");
  });
});

describe("candidate types (T3.6)", () => {
  const status = (value: unknown, overrides: Partial<NotificationGroup> = {}) =>
    copy(candidateGroup({ latest: { id: "c1", created_at: "2026-11-26T18:00:00Z", actor: null, payload: { status: value } }, ...overrides }));
  const ofType = (type: string, overrides: Partial<NotificationGroup> = {}) => copy(candidateGroup({ type, ...overrides }));

  it("status changed names the new candidate-facing status, with the company as subtitle", () => {
    expect(status("in_process")).toEqual({
      title: "Tu postulación a Analista de nómina pasó a En proceso", subtitle: "Grupo Altavista", icon: "status", tone: "info", urgency: null,
      badge: { label: "En proceso", variant: "review" },
    });
    expect(status("submitted").title).toBe("Tu postulación a Analista de nómina pasó a Enviada");
  });

  it("status changed carries the application status badge of design 04 (T4.3)", () => {
    expect(status("submitted").badge).toEqual({ label: "Enviada", variant: "info" });
    expect(status("in_process").badge).toEqual({ label: "En proceso", variant: "review" });
    expect(status("closed").badge).toEqual({ label: "Cerrada", variant: "neutral" });
  });

  it("an unknown or missing status, and every other type, carry no status badge", () => {
    expect(status("archived")).not.toHaveProperty("badge");
    expect(status(undefined)).not.toHaveProperty("badge");
    // candidate_test_pending: design 04 shows a due-date badge, but the payload is only {invitation_id}.
    expect(ofType("candidate_test_pending")).not.toHaveProperty("badge");
    expect(ofType("candidate_message_received")).not.toHaveProperty("badge");
    for (const type of NOTIFICATION_TYPES.filter(t => !t.startsWith("candidate_"))) {
      expect(copy(single(type, { commitment_date: "2026-11-26", status: "in_process" }))).not.toHaveProperty("badge");
    }
  });

  it("a closed status says the application closed", () => {
    expect(status("closed")).toMatchObject({ title: "Tu postulación a Analista de nómina se cerró", subtitle: "Grupo Altavista" });
  });

  it("an unknown or missing status still reads as a status change", () => {
    expect(status("archived").title).toBe("Tu postulación a Analista de nómina cambió de estado");
    expect(status(undefined).title).toBe("Tu postulación a Analista de nómina cambió de estado");
  });

  it("message received names the company and the vacancy and sends to the application", () => {
    expect(ofType("candidate_message_received")).toEqual({
      title: "Grupo Altavista te dejó un mensaje sobre Analista de nómina", subtitle: "Abre tu postulación para leerlo.",
      icon: "message", tone: "primary", urgency: null,
    });
  });

  it("test pending names vacancy and company in the subtitle", () => {
    expect(ofType("candidate_test_pending")).toEqual({
      title: "Tienes una prueba psicométrica pendiente", subtitle: "Analista de nómina · Grupo Altavista",
      icon: "test", tone: "review", urgency: null,
    });
  });

  it("an unresolved company or vacancy degrades to «una empresa» / «una vacante»", () => {
    const orphan = { company: null, job: null };
    expect(status("in_process", orphan)).toMatchObject({ title: "Tu postulación a una vacante pasó a En proceso", subtitle: null });
    expect(ofType("candidate_message_received", orphan).title).toBe("Una empresa te dejó un mensaje sobre una vacante");
    expect(ofType("candidate_test_pending", orphan).subtitle).toBeNull();
    expect(ofType("candidate_test_pending", { company: null }).subtitle).toBe("Analista de nómina");
    expect(ofType("candidate_test_pending", { company: undefined, job: { id: jobId, title: " " } }).subtitle).toBeNull();
  });
});

describe("the client", () => {
  const answered = (approved: string, rejected: string, over: Partial<ReturnType<typeof clientAnsweredGroup>> = {}) => {
    const group = clientAnsweredGroup(over);
    return describeNotification({ ...group, latest: { ...group.latest, payload: { ...group.latest.payload, approved, rejected } } }, now);
  };
  it.each([
    ["2", "1", "Laura respondió por 3 candidatos de Analista de nómina", "Le interesan 2 candidatos y 1 no", "success"],
    ["1", "2", "Laura respondió por 3 candidatos de Analista de nómina", "Le interesa 1 candidato y 2 no", "success"],
    ["3", "0", "Laura respondió por 3 candidatos de Analista de nómina", "Le interesan 3 candidatos", "success"],
    ["0", "2", "Laura respondió por 2 candidatos de Analista de nómina", "No le interesan 2 candidatos", "muted"],
    ["1", "0", "Laura respondió por 1 candidato de Analista de nómina", "Le interesa 1 candidato", "success"],
  ])("tells %s yes and %s no", (yes, no, title, subtitle, tone) => {
    expect(answered(yes, no)).toMatchObject({ title, subtitle, tone, urgency: null });
  });

  it("names the only candidate, who is visible to this recruiter", () => {
    const sample = [{ participation_id: anaParticipation, name: "Ana López" }];
    expect(answered("1", "0", { sample }).subtitle).toBe("Le interesa Ana López");
    expect(answered("0", "1", { sample }).subtitle).toBe("No le interesa Ana López");
    expect(describeNotification(clientQuestionGroup(), now)).toMatchObject({ title: "Laura te hizo una pregunta", subtitle: "Ana López · Analista de nómina", icon: "client-question" });
  });

  it("still reads when the person, the candidate or the counts are not there", () => {
    expect(answered("x", "", { contact_first_name: undefined })).toMatchObject({ title: "El cliente respondió por 0 candidatos de Analista de nómina", subtitle: null });
    expect(describeNotification(clientQuestionGroup({ contact_first_name: undefined, sample: [{ participation_id: anaParticipation, name: null }] }), now)).toMatchObject({ title: "El cliente te hizo una pregunta", subtitle: "Analista de nómina" });
  });

  it("opens the candidate where the conversation is", () => {
    expect(notificationTarget({ kind: "client", job_id: jobId, participation_id: anaParticipation })).toEqual({ href: `/empresa/vacantes/${jobId}/pipeline?candidato=${anaParticipation}&ver=cliente`, destination: "Candidato" });
  });
});

describe("links", () => {
  const pid = anaParticipation;
  it("maps every link kind to its route and destination", () => {
    expect(notificationTarget({ kind: "vacancy", job_id: jobId })).toEqual({ href: `/empresa/vacantes/${jobId}/pipeline`, destination: "Pipeline" });
    expect(notificationTarget({ kind: "vacancy_candidates", job_id: jobId })).toEqual({ href: `/empresa/vacantes/${jobId}/pipeline`, destination: "Pipeline" });
    expect(notificationTarget({ kind: "participation", job_id: jobId, participation_id: pid })).toEqual({ href: `/empresa/vacantes/${jobId}/pipeline?candidato=${pid}`, destination: "Candidato" });
    expect(notificationTarget({ kind: "vacancy_delivery", job_id: jobId })).toEqual({ href: `/empresa/vacantes/${jobId}/configuracion/entrega`, destination: "Entrega" });
    expect(notificationTarget({ kind: "application", job_id: jobId, participation_id: pid })).toEqual({ href: `/candidato/postulaciones?postulacion=${pid}`, destination: "Postulación" });
    expect(notificationTarget({ kind: "assessment", invitation_id: pid })).toEqual({ href: `/candidato/evaluaciones/${pid}`, destination: "Evaluación" });
  });

  it("a null link is not clickable", () => {
    expect(notificationTarget(null)).toBeNull();
  });

  it("sample candidates link to the participation", () => {
    expect(participationHref(jobId, pid)).toBe(`/empresa/vacantes/${jobId}/pipeline?candidato=${pid}`);
  });
});

describe("days", () => {
  it("labels today, yesterday and older days in Mexico City", () => {
    expect(dayLabel(dayKey("2026-11-26T18:00:00Z"), now)).toBe("Hoy");
    // 05:00 UTC on the 26th is still the 25th in Mexico City.
    expect(dayLabel(dayKey("2026-11-26T05:00:00Z"), now)).toBe("Ayer");
    expect(dayLabel(dayKey("2026-11-23T18:00:00Z"), now)).toBe("Lunes 23 de noviembre");
    expect(dayLabel(dayKey("2025-11-23T18:00:00Z"), now)).toBe("Domingo 23 de noviembre de 2025");
  });
});

describe("bell and summary", () => {
  it("names the bell with the unread count", () => {
    expect(bellLabel(3)).toBe("Notificaciones, 3 sin leer");
    expect(bellLabel(0)).toBe("Notificaciones, todo leído");
    expect(bellLabel(null)).toBe("Notificaciones");
  });

  it("caps the badge at 9+ and hides it when there is nothing unread", () => {
    expect(bellBadge(1)).toBe("1");
    expect(bellBadge(9)).toBe("9");
    expect(bellBadge(10)).toBe("9+");
    expect(bellBadge(0)).toBeNull();
    expect(bellBadge(null)).toBeNull();
  });

  it("summarises the inbox state", () => {
    expect(inboxSummary({ loading: true, unread: 3, attention: 1 })).toBe("Cargando…");
    expect(inboxSummary({ loading: false, unread: 3, attention: 1 })).toBe("3 sin leer · 1 requiere atención");
    expect(inboxSummary({ loading: false, unread: 6, attention: 2 })).toBe("6 sin leer · 2 requieren atención");
    expect(inboxSummary({ loading: false, unread: 2, attention: 0 })).toBe("2 sin leer");
    expect(inboxSummary({ loading: false, unread: 0, attention: 0 })).toBe("Todo leído");
    expect(inboxSummary({ loading: false, unread: null, attention: null })).toBe("");
  });

  it("labels the sample toggle", () => {
    expect(sampleToggleLabel({ count: 2, shown: 2 }, false)).toBe("Ver los 2");
    expect(sampleToggleLabel({ count: 5, shown: 3 }, false)).toBe("Ver los últimos 3");
    // Three notices about two people: they are the two there are.
    expect(sampleToggleLabel({ count: 3, shown: 2 }, false)).toBe("Ver los 2");
    expect(sampleToggleLabel({ count: 5, shown: 3 }, true)).toBe("Ocultar");
  });
});

describe("filters (T3.5, design 07)", () => {
  it("maps the four type groups to the backend types", () => {
    expect(FILTER_GROUPS.map(g => g.label)).toEqual(["Postulaciones", "Entregas", "Vacantes y equipo", "Pruebas", "Clientes", "Candidatos"]);
    expect(filterTypes(["deliveries"])).toEqual(["delivery_due_soon", "delivery_overdue", "assignment_deadline_due_soon", "assignment_deadline_overdue"]);
    expect(filterTypes(["applications", "tests"])).toEqual(["application_received", "psychometric_completed", "psychometric_pending"]);
    expect(filterTypes(["team"])).toEqual(["vacancy_assigned", "vacancy_reassigned", "vacancy_unassigned", "vacancy_team_added"]);
    expect(filterTypes([])).toEqual([]);
  });

  it("sums the facet counts of a group, ignoring types outside it", () => {
    const types = [{ type: "delivery_overdue", count: 2 }, { type: "assignment_deadline_due_soon", count: 1 }, { type: "application_received", count: 4 }, { type: "future_type", count: 9 }];
    expect(filterGroupCount(types, "deliveries")).toBe(3);
    expect(filterGroupCount(types, "applications")).toBe(4);
    expect(filterGroupCount(types, "tests")).toBe(0);
  });

  it("names an untitled vacancy", () => {
    expect(jobTitle("Analista de Nómina")).toBe("Analista de Nómina");
    expect(jobTitle(null)).toBe("Vacante sin título");
    expect(jobTitle("  ")).toBe("Vacante sin título");
  });

  it("summarises the active filters in one line", () => {
    expect(filterSummary(["applications"], [{ id: jobId, title: "Analista de Nómina" }])).toBe("Postulaciones · Analista de Nómina");
    expect(filterSummary(["deliveries", "tests"], [{ id: "a", title: "A" }, { id: "b", title: null }])).toBe("2 tipos · 2 vacantes");
    expect(filterSummary([], [{ id: "b", title: null }])).toBe("Vacante sin título");
    expect(filterSummary(["team"], [])).toBe("Vacantes y equipo");
    expect(filterSummary([], [])).toBe("");
  });

  it("counts the active filters for screen readers", () => {
    expect(activeFiltersLabel(1)).toBe(", 1 filtro activo");
    expect(activeFiltersLabel(3)).toBe(", 3 filtros activos");
  });

  it("labels the popover's results button", () => {
    expect(showResultsLabel(1)).toBe("Ver 1 notificación");
    expect(showResultsLabel(4)).toBe("Ver 4 notificaciones");
    expect(showResultsLabel(0)).toBe("Ver 0 notificaciones");
    expect(showResultsLabel(null)).toBe("Ver notificaciones");
  });

  it("says when the vacancy list is cut", () => {
    expect(jobsShownNote(50, 63)).toBe("Mostrando 50 de 63 vacantes");
  });

  it("explains an empty filtered result", () => {
    expect(noResultsDescription("Pruebas · Ejecutivo", "unread")).toBe("Ninguna notificación sin leer coincide con Pruebas · Ejecutivo. Los filtros se conservan para que ajustes uno.");
    expect(noResultsDescription("Pruebas", "all")).toBe("Ninguna notificación coincide con Pruebas. Los filtros se conservan para que ajustes uno.");
  });

  it("reports a read-all", () => {
    expect(markedAllStatus(1)).toBe("1 marcada como leída");
    expect(markedAllStatus(7)).toBe("7 marcadas como leídas");
  });
});

describe("what the recruiters of a vacancy are told", () => {
  const ana = { sample: [{ participation_id: anaParticipation, name: "Ana López" }], stage_name: "Screening" };
  const said = (type: string, payload: Record<string, unknown>, over: Partial<NotificationGroup> = {}) => { const { title, subtitle } = copy(single(type, payload, { ...ana, ...over })); return [title, subtitle]; };
  const system = { latest: { id: "n1", created_at: "2026-11-26T18:00:00Z", actor: null, payload: { change: "moved" } } };

  it("who moved, discarded or recovered somebody, and to where", () => {
    expect(said("candidate_moved", { change: "moved" })).toEqual(["Olga Owner movió a Ana López a Screening", "Analista de nómina"]);
    expect(said("candidate_moved", {}, system)).toEqual(["PeopleFlow movió a Ana López a Screening", "Analista de nómina"]);
    expect(said("candidate_moved", { change: "discarded" }, { stage_name: undefined })).toEqual(["Olga Owner descartó a Ana López", "Analista de nómina"]);
    expect(said("candidate_moved", { change: "recovered" })).toEqual(["Olga Owner recuperó a Ana López", "Volvió a Screening en Analista de nómina"]);
    // A column that is gone is not named, and somebody who left the company is not «PeopleFlow».
    expect(said("candidate_moved", { change: "moved" }, { stage_name: undefined, latest: { ...system.latest, actor: { user_id: olgaId, name: null } } })).toEqual(["Alguien movió a Ana López", "Analista de nómina"]);
    expect(said("candidate_moved", { change: "moved" }, { count: 3, sample: [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: null }] })).toEqual(["3 cambios en Analista de nómina", "Ana López y Candidato"]);
    // The same person three times is one person; and beyond the names that come nobody is counted.
    expect(said("candidate_moved", { change: "moved" }, { count: 3 })).toEqual(["3 cambios en Analista de nómina", "Ana López"]);
    expect(said("candidate_moved", { change: "moved" }, { count: 9, sample: ["Ana", "Luis", "Eva"].map(name => ({ participation_id: name, name })) })).toEqual(["9 cambios en Analista de nómina", "Ana, Luis, Eva y más"]);
  });

  it.each([
    [{ decision: "rejected", outcome: "returned", reason_code: "location_availability" }, "Olga Owner dice que Ana López no avanza", "Regresó a Screening en Analista de nómina. Motivo: por ubicación o disponibilidad"],
    [{ decision: "rejected", outcome: "stayed", reason_code: "other" }, "Olga Owner dice que Ana López no avanza", "Te toca decidir qué sigue en Analista de nómina"],
    [{ decision: "rejected", outcome: "left" }, "Olga Owner dice que Ana López no avanza", "Analista de nómina"],
    [{ decision: "approved", outcome: "moved" }, "Olga Owner dio el visto bueno a Ana López", "Pasó a Screening en Analista de nómina"],
    [{ decision: "approved", outcome: "proposed" }, "Olga Owner dio el visto bueno a Ana López", "Te toca moverlo de columna en Analista de nómina"],
  ])("what whoever is in charge said: %o", (payload, title, subtitle) => { expect(said("team_answered", payload)).toEqual([title, subtitle]); });

  it("approval_asked: who asks and for whom", () => {
    expect(said("approval_asked", { change: "asked" })).toEqual(["Olga Owner te pide el visto bueno de Ana López", "Analista de nómina"]);
    expect(said("approval_asked", { change: "asked" }, { latest: { ...system.latest, actor: null, payload: { change: "asked" } } })).toEqual(["Te piden el visto bueno de Ana López", "Analista de nómina"]);
    expect(said("approval_asked", { change: "replied" })).toEqual(["Olga Owner respondió tu pregunta sobre Ana López", "Analista de nómina"]);
    expect(said("approval_asked", { change: "replied" }, { count: 3, sample: [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: "Luis" }] })).toEqual(["Olga Owner respondió tu pregunta sobre Ana López", "También te piden otros vistos buenos en Analista de nómina"]);
    expect(said("approval_asked", { change: "asked" }, { count: 3, sample: [{ participation_id: anaParticipation, name: "Ana López" }, { participation_id: luisParticipation, name: null }] })).toEqual(["Te piden el visto bueno en Analista de nómina", "Ana López y Candidato"]);
  });

  it("approval_question: who asks", () => {
    expect(said("approval_question", {})).toEqual(["Olga Owner pregunta por Ana López", "Analista de nómina"]);
  });

  it("approval_late: whose time is up", () => {
    expect(said("approval_late", {})).toEqual(["Se pasó el tiempo del visto bueno de Ana López", "Analista de nómina"]);
  });
});
