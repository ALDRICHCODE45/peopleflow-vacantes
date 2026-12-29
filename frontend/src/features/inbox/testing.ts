import type { Inbox, InboxItem } from "./model";

/** Test data only: one item with the shape of the contract. */
const uuid = (digit: number) => `${String(digit).repeat(8)}-${String(digit).repeat(4)}-4${String(digit).repeat(3)}-8${String(digit).repeat(3)}-${String(digit).repeat(12)}`;
export const candidate = (digit: number, full_name: string, business_days_in_stage = 1) => ({ participation_id: uuid(digit), full_name, submission_id: uuid(digit), business_days_in_stage });
export const inboxItem = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: `question:${uuid(1)}`, kind: "question", late: false, at: "2027-01-04T16:39:00Z", vacancy: { id: uuid(9), title: "Coordinador de Logística" }, client: { id: uuid(8), kind: "client", name: "Cerro Alto" },
  stage: { id: uuid(7), name: "Entrevista con el cliente" }, candidates: [candidate(1, "Ana Sofía Beltrán Ruiz")], candidates_total: 1,
  contacts: [{ contact_id: uuid(5), full_name: "Laura Méndez", opened_at: null, undelivered: false }], contact_name: "Laura Méndez", text: "¿Puede viajar a Saltillo?", reason_code: null,
  sent_at: "2027-01-04T15:00:00Z", due_at: null, reminders_sent: 0, snoozed_until: null, done: null, interview: null, proposal: null, approval: null, ...over,
});
/** Rafa sends Mariana to whoever is in charge. */
export const approvalItem = (kind: "approval" | "approval_waiting" | "approval_question" | "team_declined" | "team_approved" = "approval", over: Partial<InboxItem> = {}): InboxItem => inboxItem({
  id: `${kind}:${uuid(2)}`, kind, contacts: [], contact_name: kind === "approval" ? "Rafa Ortega" : "Carlos Ruiz", text: null, reason_code: null, due_at: "2027-01-06T16:39:00Z", stage: { id: uuid(7), name: "Validación interna" },
  candidates: [{ ...candidate(1, "Mariana Torres Vega"), submission_id: null }], approval: { id: uuid(2) }, ...over,
});
type Guest = NonNullable<InboxItem["interview"]>["guests"][number];
export const invited = (name: string, kind: string, response: Guest["response"] = "confirmed", over: Partial<Guest> = {}): Guest => ({ name, kind, response, responded_at: response === "pending" ? null : "2027-01-04T15:40:00Z", note: null, me: false, ...over });
/** Thursday 7 January 2027, 10:30 in central Mexico, with Laura. */
export const interviewItem = (kind: InboxItem["kind"], over: Partial<NonNullable<InboxItem["interview"]>> = {}, rest: Partial<InboxItem> = {}): InboxItem => inboxItem({
  id: `${kind}:${uuid(4)}`, kind, contacts: [], contact_name: null, text: null, sent_at: null, candidates: [{ ...candidate(1, "Paola Garza Ruiz"), submission_id: null }],
  interview: { id: uuid(4), starts_at: "2027-01-07T16:30:00Z", duration_minutes: 45, mode: "video", place: "https://meet.example/paola", guests: [invited("Paola Garza Ruiz", "candidate"), invited("Laura Méndez", "contact")], process_finished: false, ...over }, ...rest,
});
export const inboxOf = (items: InboxItem[], over: Partial<Inbox> = {}): Inbox => ({ counts: { todo: items.length, waiting: 0, snoozed: 0 }, types: { question: items.length, decide: 0, delivery: 0, stalled: 0, interview: 0 }, clients: [], items, next_cursor: null, ...over });

/** Paola finished the test, and a rule proposes the next column. */
export const proposedItem = (trigger: NonNullable<InboxItem["proposal"]>["trigger"] = "test_finished", over: Partial<InboxItem> = {}): InboxItem => inboxItem({
  id: `proposed:${uuid(6)}`, kind: "proposed", contacts: [], contact_name: null, text: null, sent_at: null, stage: { id: uuid(7), name: "Screening OK" }, candidates: [{ ...candidate(1, "Paola Garza Ruiz"), submission_id: null }],
  proposal: { run_id: uuid(6), trigger, next_stage: { id: uuid(3), name: "En proceso" } }, ...over,
});
export const arrivedItem = (over: Partial<InboxItem> = {}): InboxItem => inboxItem({
  id: `arrived:${uuid(9)}:${uuid(7)}`, kind: "arrived", contacts: [], contact_name: null, text: "Revisa su perfil", sent_at: null, stage: { id: uuid(7), name: "Screening" }, candidates: [{ ...candidate(1, "Paola Garza Ruiz", 0), submission_id: null }], ...over,
});
