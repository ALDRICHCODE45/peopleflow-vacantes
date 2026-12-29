import { describe, expect, it } from "vitest";
import { boardFixture } from "@/features/pipeline-movement/board-fixture";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import type { Criterion, Mark } from "@/features/vacancy-checklist/model";
import type { ClientSettings } from "@/features/process-templates/model";
import { cannotSend, cents, dueDate, effectiveTarget, latestByCandidate, newDraft, outcomeText, previewGroup, problems, recipientsText, sendBody, stagePlan, suggestedMessage, type Draft } from "./compose";
import type { Contact, Known, Overview } from "./model";
import { submission } from "./testing";

const board: Board = boardFixture();
const at = (stage: number, id: string, name = "Mariana Torres Vega"): Participation => ({ ...board.participations[0], id, stage_id: board.stages[stage].id, discard: null, candidate: { ...board.participations[0].candidate, full_name: name } });
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", BATCH = "33333333-3333-4333-8333-333333333333", CRITERION = "44444444-4444-4444-8444-444444444444";
const contact = (id: string, name: string, decides = true): Contact => ({ id, full_name: name, email: "x@cliente.example", phone: null, can_decide: decides, disabled_at: null });
const laura = contact("55555555-5555-4555-8555-555555555555", "Laura Méndez"), mira = contact("66666666-6666-4666-8666-666666666666", "Mira Cantú", false);
const overview: Overview = { items: [], client: { id: "77777777-7777-4777-8777-777777777777", kind: "client", name: "Cerro Alto" }, sending_enabled: true };
const criteria = [{ id: CRITERION, label: "Manejo de un WMS", importance: "required", kind: "manual", params: {} }] as unknown as Criterion[];
const marks = [{ participation_id: A, criterion_id: CRITERION, verdict: "met", note: "Pide más de lo que paga el cliente", marked_by: { id: B, full_name: "Daniela" }, marked_at: "2027-01-04T15:00:00Z" }] as unknown as Mark[];
const placement = board.stages.findIndex(stage => stage.kind === "placement");
const directo: ClientSettings = { cv: true, requirements: true, days: 7, auto_advance: true, message: null };
const ready = (over: Partial<Draft> = {}): Draft => ({ ...newDraft(BATCH, directo), contacts: [laura.id], consent: true, ...over });

describe("where a send leaves the candidates", () => {
  it("proposes the next stage, lets them stay or go back, and says why it cannot skip", () => {
    const plan = stagePlan(board, [at(1, A), at(1, B)]);
    if (plan.kind !== "same") throw new Error("same stage");
    expect(plan.next).toBe(board.stages[2].id);
    expect(effectiveTarget(plan, null)).toBe(board.stages[2].id);
    expect(effectiveTarget(plan, board.stages[1].id)).toBe(board.stages[1].id);
    expect(effectiveTarget(plan, board.stages[0].id)).toBe(board.stages[0].id);
    expect(plan.choices.map(choice => choice.id)).not.toContain(board.stages[placement].id);
    const first = stagePlan(board, [at(0, A)]);
    if (first.kind !== "same") throw new Error("same stage");
    const skipped = first.choices.find(choice => choice.id === board.stages[2].id);
    expect(skipped).toMatchObject({ blocked: true, detail: `Antes tienen que pasar por «${board.stages[1].name}»` });
    expect(effectiveTarget(first, board.stages[2].id)).toBeUndefined();
  });

  it("leaves where they are those who already wait for the client, also just before Placement", () => {
    const waiting = board.stages[1], plan = stagePlan(board, [at(1, A)], new Set([waiting.id]));
    if (plan.kind !== "same") throw new Error("same stage");
    expect(effectiveTarget(plan, null)).toBe(waiting.id);
    expect(plan.choices.map(choice => choice.detail).slice(0, 3)).toEqual(["Los regresa", "Aquí esperan su respuesta. Recomendada", "La que sigue"]);
    // The next one is still there for whoever wants it.
    expect(effectiveTarget(plan, board.stages[2].id)).toBe(board.stages[2].id);
    const last = board.stages[placement - 1].id;
    expect(effectiveTarget(stagePlan(board, [at(placement - 1, A)], new Set([last])), null)).toBe(last);
    expect(stagePlan(board, [at(0, A), at(1, B)], new Set([waiting.id]))).toEqual({ kind: "mixed", blocked: [], stays: waiting.name });
  });

  it("never hires anybody by sending them: before Placement a stage has to be chosen", () => {
    const plan = stagePlan(board, [at(placement - 1, A)]);
    expect(effectiveTarget(plan, null)).toBeUndefined();
    expect(problems(ready(), [laura], [at(placement - 1, A)], plan, "Hola").map(entry => entry.field)).toEqual(["stage"]);
  });

  it("sends people from different stages each to their own next one", () => {
    const items = [at(0, A), at(1, B)];
    const plan = stagePlan(board, items);
    expect(plan).toEqual({ kind: "mixed", blocked: [], stays: null });
    expect(sendBody(ready(), overview, items, plan, "Hola", [], [])?.target_stage_id).toBeNull();
    const stuck = stagePlan(board, [at(0, A), at(placement - 1, B, "Jorge Luis Castañeda Ruiz")]);
    expect(problems(ready(), [laura], items, stuck, "Hola")[0].text).toContain("Jorge Luis no tiene una etapa siguiente");
  });
});

describe("what is missing", () => {
  const items = [at(1, A)], plan = stagePlan(board, items);
  const fields = (draft: Draft, contacts = [laura, mira], message = "Hola") => problems(draft, contacts, items, plan, message).map(entry => `${entry.field}: ${entry.text}`);

  it("asks for a person who can answer, a message and the candidates' consent", () => {
    expect(fields(ready({ contacts: [], consent: false }), [laura], " ")).toEqual(["contacts: Elige quién los recibe", "message: Escribe un mensaje", "consent: Confírmalo para poder enviar. Si alguien no lo sabe, avísale primero"]);
    expect(fields(ready({ contacts: [mira.id] }))).toEqual(["contacts: Elige al menos a una persona que pueda responder"]);
    expect(fields(ready())).toEqual([]);
  });

  it("does not guess a pay it cannot read", () => {
    const share = { ...ready().share, salary: true };
    expect(fields(ready({ share }))[0]).toContain("al menos una persona");
    expect(fields(ready({ share, salaries: { [A]: "treinta mil" } }))[0]).toContain("Escribe solo la cantidad");
    expect(fields(ready({ share, salaries: { [A]: "32,000" } }))).toEqual([]);
    expect([cents("$32,000"), cents("32000.5"), cents("0"), cents("-5"), cents("1.234.5")]).toEqual([3200000, 3200050, null, null, null]);
  });
});

describe("what leaves this screen", () => {
  const items = [at(1, A)], plan = stagePlan(board, items);
  const known: Known[] = [{ participation_id: A, has_cv: true, disclosed: { full_name: "Mariana Torres Vega", current_company: "Transportes del Bajío", phone: "81 1234 5601", email: "m@correo.mx" } }];
  const body = (draft: Draft) => sendBody(draft, overview, items, plan, " Hola ", criteria, marks)!;
  const preview = (draft: Draft) => previewGroup(draft, items, known, "Hola", "Logística", "Daniela Ríos", criteria, marks).items[0];

  it("keeps a private note private unless the recruiter turns it on, in the request and in the preview", () => {
    expect(body(ready()).candidates[0].checklist).toEqual([{ id: CRITERION, result: "met", share_note: false }]);
    expect(preview(ready()).checklist[0].note).toBeNull();
    const shared = ready({ share: { ...ready().share, notes: true } });
    expect(body(shared).candidates[0].checklist![0].share_note).toBe(true);
    expect(preview(shared).checklist[0].note).toBe("Pide más de lo que paga el cliente");
  });

  it("never carries a person's data, and asks for written consent to show a pay", () => {
    expect(JSON.stringify(body(ready({ share: { ...ready().share, contact: true } })))).not.toMatch(/Mariana|81 1234|correo\.mx|Pide más/);
    expect(body(ready()).consent_basis).toBe("candidate_informed");
    const pay = body(ready({ share: { ...ready().share, salary: true }, salaries: { [A]: "32,000" } }));
    expect([pay.consent_basis, pay.candidates[0].expected_salary]).toEqual(["explicit_consent", { amount: 3200000, currency: "MXN", period: "monthly" }]);
    // Typed and then hidden: it does not travel.
    expect(body(ready({ salaries: { [A]: "32,000" } })).candidates[0].expected_salary).toBeNull();
  });

  it("previews only what is shared", () => {
    expect(preview(ready())).toMatchObject({ candidate_phone: null, candidate_email: null, candidate_salary: null, has_cv: true, candidate_current_employer: "Transportes del Bajío" });
    expect(preview(ready({ share: { ...ready().share, contact: true, cv: false } }))).toMatchObject({ candidate_phone: "81 1234 5601", has_cv: false, cv_type: null });
  });
});

describe("small decisions", () => {
  it("does not ask for an answer on a weekend", () => {
    const thursday = new Date(2027, 0, 7, 10);
    expect([dueDate("soon", thursday)?.getDay(), dueDate("week", thursday)?.getDate(), dueDate("none", thursday)]).toEqual([1, 14, null]);
  });

  it("ends a day of their own at the hour of the other two, a weekend too", () => {
    const now = new Date(2027, 0, 7, 10), week = dueDate("week", now)!, day = dueDate("custom", now, "2027-01-16")!;
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2027, 0, 16]);
    expect([day.getHours(), day.getMinutes()]).toEqual([week.getHours(), week.getMinutes()]);
  });

  it("suggests a message that follows who receives it", () => {
    expect(suggestedMessage([laura], [at(1, A)], "Logística")).toBe("Laura, te presento a Mariana para Logística.");
    expect(suggestedMessage([], [at(1, A), at(1, B)], "Logística")).toBe("Te comparto estos 2 candidatos para Logística.");
  });

  it("says why somebody cannot be chosen", () => {
    expect(cannotSend(at(1, A), board, undefined)).toBeNull();
    expect(cannotSend(at(1, A), board, submission({ status: "sent" }))).toBe("Ya lo tiene Laura");
    expect(cannotSend(at(1, A), board, submission({ status: "withdrawn" }))).toBeNull();
    expect(cannotSend(at(placement, A), board, undefined)).toBe("Ya está contratado");
  });

  it("keeps the newest submission of each person and names who has it", () => {
    const items = [submission({ id: B, participation_id: A, status: "sent" }), submission({ id: BATCH, participation_id: A, status: "withdrawn" })];
    expect(latestByCandidate(items).get(A)?.id).toBe(B);
    const person = (name: string) => ({ contact_id: A, full_name: name, first_viewed_at: null, undelivered: false });
    expect(recipientsText(submission({ recipients: [person("Laura Méndez"), person("Roberto Salas")] }))).toBe("Laura y Roberto");
    expect(recipientsText(submission({ recipients: [person("Laura Méndez"), person("Roberto Salas"), person("Mira Cantú")] }))).toBe("Laura y 2 más");
  });

  it("sends auto_advance only when false, and absent means true", () => {
    const items = [at(1, A)], plan = stagePlan(board, items);
    const body = (draft: Draft) => sendBody(draft, overview, items, plan, "Hola", [], [])!;
    expect(body(ready())).not.toHaveProperty("auto_advance");
    expect(body(ready({ autoAdvance: true }))).not.toHaveProperty("auto_advance");
    expect(body(ready({ autoAdvance: false })).auto_advance).toBe(false);
  });

  it("says whose turn it is after an approval that moves nobody, until somebody moves them", () => {
    const name = (id: string) => board.stages.find(s => s.id === id)?.name ?? "?";
    const manual = submission({ status: "approved", effective_at: "2027-01-07T10:00:00Z", outcome: { moved: false, reason: "manual" } });
    expect(outcomeText(manual, name, { ...at(1, A), moved_at: "2027-01-06T10:00:00Z" })).toBe("Te toca moverlo");
    expect(outcomeText(manual, name, { ...at(1, A), moved_at: "2027-01-08T10:00:00Z" })).toBe("Elegiste moverlo tú");
    expect(outcomeText(submission({ status: "approved", outcome: { moved: true, from_stage_id: "a", to_stage_id: "b" } }), name)).toMatch(/Avanzó solo/);
    const no = (outcome: { moved: boolean; reason: string; to_stage_id?: string }) => outcomeText(submission({ status: "rejected", outcome }), () => "Screening");
    expect([no({ moved: true, reason: "rejected", to_stage_id: "a" }), no({ moved: false, reason: "undone", to_stage_id: "a" }), no({ moved: false, reason: "rejected" })]).toEqual(["Regresó solo a «Screening»", "Lo dejaste en «Screening»", null]);
  });
});

describe("the pay each one asked for when applying", () => {
  const salary = { amount: 32000, currency: "MXN", period: "monthly", basis: "net" } as const;
  const items = [{ ...at(1, A), expected_salary: salary }, { ...at(1, B), expected_salary: { amount: 36000, currency: "USD", period: "annual", basis: "gross" } as const }];
  const plan = stagePlan(board, items);
  const pays = (draft: Draft, people: Participation[] = items) => sendBody(draft, overview, people, plan, "Hola", [], [])!.candidates.map(person => person.expected_salary);
  const share = { ...newDraft(BATCH, directo).share, salary: true };
  it("is not sent until the recruiter turns it on", () => expect(pays(ready())).toEqual([null, null]));
  it("comes by month, each person in their own currency, and the client's page shows the same", () => {
    const sent = [{ amount: 3_200_000, currency: "MXN", period: "monthly" }, { amount: 300_000, currency: "USD", period: "monthly" }];
    expect(pays(ready({ share }))).toEqual(sent);
    expect(previewGroup(ready({ share }), items, [], "Hola", "Logística", "Daniela", [], []).items.map(person => person.candidate_salary)).toEqual(sent);
  });
  it("gives way to what the recruiter writes, and stays empty when they empty it", () => {
    expect(pays(ready({ share, salaries: { [A]: "30,500", [B]: "" } }))).toEqual([{ amount: 3_050_000, currency: "MXN", period: "monthly" }, null]);
    expect(problems(ready({ share, salaries: { [A]: "", [B]: "" } }), [laura], items, plan, "Hola").map(problem => problem.field)).toContain("salary");
  });
  it("leaves the box empty for whoever did not say it", () => expect(pays(ready({ share }), [items[0], { ...at(1, B), expected_salary: null }])).toEqual([{ amount: 3_200_000, currency: "MXN", period: "monthly" }, null]));
});

describe("starting from vacancy settings", () => {
  const thursday = new Date("2027-01-07T12:00:00Z");

  it("maps 7 days to «week» and 2 to «soon»", () => {
    expect(newDraft(BATCH, directo, thursday)).toMatchObject({ due: "week", customDate: null, autoAdvance: true, message: null, share: { checklist: true, cv: true, notes: false, salary: false, contact: false } });
    expect(newDraft(BATCH, { ...directo, days: 2 }, thursday)).toMatchObject({ due: "soon", customDate: null });
  });

  it("maps other days to «custom» with the date moved off the weekend", () => {
    expect(newDraft(BATCH, { ...directo, days: 3 }, thursday)).toMatchObject({ due: "custom", customDate: "2027-01-11" });
    expect(newDraft(BATCH, { ...directo, days: 6 }, thursday)).toMatchObject({ due: "custom", customDate: "2027-01-13" });
    expect(newDraft(BATCH, { ...directo, days: 9 }, thursday)).toMatchObject({ due: "custom", customDate: "2027-01-18" });
  });

  it("never turns on salary, contact or notes", () => {
    const full: ClientSettings = { cv: false, requirements: false, days: 10, auto_advance: false, message: "Hola" };
    expect(newDraft(BATCH, full, thursday).share).toMatchObject({ salary: false, contact: false, notes: false });
  });

  it("uses cv, requirements, auto_advance and message from the settings", () => {
    const draft = newDraft(BATCH, { cv: false, requirements: false, days: 7, auto_advance: false, message: "Revísalos" }, thursday);
    expect(draft).toMatchObject({ share: { cv: false, checklist: false }, autoAdvance: false, message: "Revísalos" });
  });

});
