import type { Inbox, InboxItem } from "./model";

/** Test data only: one item with the shape of the contract. */
const uuid = (digit: number) => `${String(digit).repeat(8)}-${String(digit).repeat(4)}-4${String(digit).repeat(3)}-8${String(digit).repeat(3)}-${String(digit).repeat(12)}`;
export const candidate = (digit: number, full_name: string, business_days_in_stage = 1) => ({ participation_id: uuid(digit), full_name, submission_id: uuid(digit), business_days_in_stage });
export const inboxItem = (over: Partial<InboxItem> = {}): InboxItem => ({
  id: `question:${uuid(1)}`, kind: "question", late: false, at: "2027-01-04T16:39:00Z", vacancy: { id: uuid(9), title: "Coordinador de Logística" }, client: { id: uuid(8), kind: "client", name: "Cerro Alto" },
  stage: { id: uuid(7), name: "Entrevista con el cliente" }, candidates: [candidate(1, "Ana Sofía Beltrán Ruiz")], candidates_total: 1,
  contacts: [{ contact_id: uuid(5), full_name: "Laura Méndez", opened_at: null, undelivered: false }], contact_name: "Laura Méndez", text: "¿Puede viajar a Saltillo?", reason_code: null,
  sent_at: "2027-01-04T15:00:00Z", due_at: null, reminders_sent: 0, snoozed_until: null, done: null, ...over,
});
export const inboxOf = (items: InboxItem[], over: Partial<Inbox> = {}): Inbox => ({ counts: { todo: items.length, waiting: 0, snoozed: 0 }, types: { question: items.length, decide: 0, delivery: 0, stalled: 0 }, clients: [], items, next_cursor: null, ...over });
