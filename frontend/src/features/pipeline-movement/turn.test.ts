import { describe, expect, it } from "vitest";
import { submission } from "@/features/client-submissions/testing";
import type { Submission } from "@/features/client-submissions/model";
import { boardFixture } from "./board-fixture";
import { daysSince, stayText, turnOf } from "./turn";

const now = new Date(2027, 0, 20, 12);
const ago = (days: number) => new Date(2027, 0, 20 - days, 9).toISOString();
const board = boardFixture();
const item = { ...board.participations[0], moved_at: ago(2), stalled: false };
const laura = { contact_id: "c", full_name: "Laura Méndez", first_viewed_at: null, undelivered: false };
const sent = (over: Partial<Submission> = {}) => submission({ recipients: [{ ...submission().recipients[0], ...laura }], due_at: null, ...over });
const answered = (status: "approved" | "rejected", over: Partial<Submission> = {}) => sent({ status, decided_by_name: "Laura Méndez", decided_at: ago(1), effective_at: ago(1), ...over });

describe("somebody in the column of the client", () => {
  const theirs = { ...board, client_stage_ids: [item.stage_id] }, falta = { kind: "send", text: "Falta enviarlo al cliente", action: "Enviar" };
  it("has to be sent, before saying that nobody moved them", () => {
    expect(turnOf({ ...item, stalled: true }, theirs, undefined, now)).toMatchObject(falta);
    expect(turnOf(item, theirs, sent({ status: "withdrawn" }), now)).toMatchObject(falta);
    // What the client said before they came back is about another time.
    expect(turnOf(item, theirs, answered("rejected", { decided_at: ago(5), effective_at: ago(5), outcome: { moved: true, reason: "rejected" } }), now)).toMatchObject(falta);
    expect(turnOf(item, board, undefined, now)).toBeNull();
  });
  it("is not asked for again once the client has it, answered it, or it was undone", () => {
    for (const one of [sent({ due_at: ago(-2) }), answered("approved", { effective_at: ago(-1), outcome: null }), answered("approved", { decided_at: ago(5), effective_at: ago(5), outcome: { moved: false, reason: "undone" } })]) expect(turnOf(item, theirs, one, now)).toBeNull();
  });
});

describe("what the team says", () => {
  const asked = (over: object = {}) => ({ ...item, approval: { id: "a", status: "waiting" as const, answerer_name: "Carlos Ruiz", note: null, asked_at: ago(1), due_at: ago(-1), late: false, settled: false, answered_by_name: null, reason_code: null, comment: null, ...over } });
  it("is somebody else's while it waits, also late, and until it takes effect", () => {
    for (const one of [asked(), asked({ late: true }), asked({ status: "approved", answered_by_name: "Olga Duarte" })]) expect(turnOf({ ...one, stalled: true }, board, undefined, now)).toBeNull();
  });
  it("is the recruiter's when a question has no reply", () => {
    expect(turnOf(asked({ question: true }), board, undefined, now)).toEqual({ kind: "answer", text: "Carlos te preguntó algo", detail: "Espera tu respuesta", action: "Responder" });
    // Even if stalled, the question comes first
    expect(turnOf({ ...asked({ question: true }), stalled: true }, board, undefined, now)).toMatchObject({ kind: "answer" });
  });
  it("is told where a no brought them back, instead of finding them there without a reason", () => {
    const back = { ...item, stalled: true, team_declined: { approval_id: "a", by_name: "Olga Duarte", reason_code: "location_availability", comment: "Vive lejos" } };
    expect(turnOf(back, board, undefined, now)).toEqual({ kind: "declined", text: "Olga dijo que no avanza", detail: "Por ubicación o disponibilidad. «Vive lejos»", action: "Revisar" });
    expect(turnOf({ ...back, team_declined: { ...back.team_declined, reason_code: null, comment: null } }, board, undefined, now)?.detail).toBe("No dijo el motivo");
    // The client has them now: that comes first.
    expect(turnOf(back, board, sent({ due_at: ago(-2) }), now)).toBeNull();
  });
  it("is the recruiter's again when they answered and nobody moved them", () => {
    expect(turnOf(asked({ status: "approved", settled: true, answered_by_name: "Olga Duarte" }), board, undefined, now)).toMatchObject({ kind: "move", text: "Te toca moverlo", detail: "Olga dio el visto bueno" });
    expect(turnOf(asked({ status: "rejected", settled: true, answered_by_name: "Olga Duarte", reason_code: "other", comment: "Vive lejos" }), board, undefined, now)).toMatchObject({ kind: "declined", text: "Olga dice que no avanza", detail: "Otro motivo. «Vive lejos»" });
  });
});

describe("whose turn it is", () => {
  it.each([
    ["a question comes before anything else", sent({ has_unanswered_messages: true }), { kind: "answer", text: "Laura te preguntó algo", action: "Responder" }],
    ["nobody got the email", sent({ recipients: [{ ...sent().recipients[0], undelivered: true }] }), { kind: "undelivered", text: "A Laura no le llegó", action: "Revisar" }],
    ["the day has passed", sent({ due_at: ago(3) }), { kind: "late", text: "Laura no ha respondido", detail: "Venció hace 3 días", action: "Revisar" }],
    ["approved, and the recruiter chose to move them", answered("approved", { outcome: { moved: false, reason: "manual" } }), { kind: "move", text: "Te toca moverlo", detail: "Le interesa a Laura", action: "Mover" }],
    ["approved, and what follows is hiring", answered("approved", { outcome: { moved: false, reason: "next_is_placement" } }), { kind: "move", action: "Mover" }],
    ["the client says no", answered("rejected", { outcome: { moved: false, reason: "rejected" }, decision_reason_code: "wrong_profile" }), { kind: "declined", text: "Laura prefiere no avanzar", detail: "El perfil no es lo que busca", action: "Revisar" }],
  ])("the recruiter's: %s", (_, value, expected) => { expect(turnOf(item, board, value as Submission, now)).toMatchObject(expected); });

  it.each([
    ["the client has it", sent({ due_at: ago(-2) })],
    ["one of two did get the email", sent({ recipients: [{ ...sent().recipients[0], undelivered: true }, sent().recipients[0]] })],
    ["the client can still change their mind", answered("approved", { effective_at: ago(-1), outcome: null })],
    ["they advanced on their own", answered("approved", { outcome: { moved: true } })],
    ["it was withdrawn", sent({ status: "withdrawn", has_unanswered_messages: true })],
    ["nothing was sent", undefined],
  ])("somebody else's or nobody's: %s", (_, value) => { expect(turnOf(item, board, value as Submission | undefined, now)).toBeNull(); });

  it("stops being theirs once they move or discard them, or the process ends", () => {
    const manual = answered("approved", { outcome: { moved: false, reason: "manual" } });
    expect(turnOf({ ...item, moved_at: ago(0) }, board, manual, now)).toBeNull();
    expect(turnOf({ ...item, discard: { discarded_at: ago(0) } as never }, board, manual, now)).toBeNull();
    expect(turnOf(item, { ...board, lifecycle: { ...board.lifecycle, process: "finished" } as never }, manual, now)).toBeNull();
  });

  it("asks for whoever the server says is stalled, unless a client has them", () => {
    const still = { ...item, stalled: true, business_days_in_stage: 7 };
    expect(turnOf(still, board, undefined, now)).toMatchObject({ kind: "stale", text: "Lleva 7 días hábiles sin moverse", action: "Revisar" });
    expect(turnOf({ ...item, stalled: false, business_days_in_stage: 6 }, board, undefined, now)).toBeNull();
    expect(turnOf(still, board, sent(), now)).toBeNull();
  });

  it("asks for nobody while the server does not say it, however old the move is", () => {
    expect(turnOf({ ...item, moved_at: ago(90) }, board, undefined, now)).toBeNull();
  });
});

it("counts days on the calendar", () => {
  expect(daysSince(new Date(2027, 0, 19, 23, 50).toISOString(), new Date(2027, 0, 20, 0, 10))).toBe(1);
  expect([0, 1, 5].map(stayText)).toEqual(["Hoy", "1 día", "5 días"]);
});

describe("an interview that the column asks for", () => {
  const due = { ...item, stalled: true, interview_due: { with: "both" } }, falta = { kind: "schedule", text: "Falta agendar su entrevista", detail: "Contigo y con tu cliente", action: "Agendar" };
  const approval = { id: "a", status: "waiting" as const, answerer_name: "Carlos Ruiz", note: null, asked_at: ago(1), due_at: ago(-1), late: false, settled: false, answered_by_name: null, reason_code: null, comment: null };
  it("goes before saying that nobody moved them, and before the approval that waits", () => {
    expect(turnOf(due, board, undefined, now)).toEqual(falta);
    expect(turnOf({ ...due, approval }, board, undefined, now)).toEqual(falta);
    expect(turnOf({ ...due, interview_due: { with: "panel" } }, board, undefined, now)).toMatchObject({ kind: "schedule", detail: "Todavía no tiene hora" });
  });
  it("waits behind a question, an answer that is ready, and what the client has", () => {
    expect(turnOf({ ...due, approval: { ...approval, question: true } }, board, undefined, now)).toMatchObject({ kind: "answer" });
    expect(turnOf({ ...due, approval: { ...approval, status: "approved", settled: true, answered_by_name: "Carlos Ruiz" } }, board, undefined, now)).toMatchObject({ kind: "move" });
    expect(turnOf(due, board, sent({ due_at: ago(-2) }), now)).toBeNull();
    expect(turnOf({ ...due, discard: { reason: "other", discarded_at: ago(0), previous_stage_id: item.stage_id, recovery_stage_id: item.stage_id } as never }, board, undefined, now)).toBeNull();
  });
});
