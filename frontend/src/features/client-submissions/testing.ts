import type { Submission } from "./model";

/** Test data only: one submission with the shape of the contract. */
export const submission = (over: Partial<Submission> = {}): Submission => ({
  id: "88888888-8888-4888-8888-888888888888", participation_id: "11111111-1111-4111-8111-111111111111", batch_id: "99999999-9999-4999-8999-999999999999", status: "sent",
  candidate_name: "Mariana Torres Vega", sent_by_name: "Daniela Ríos", sent_at: "2027-01-04T15:00:00Z", due_at: null,
  recipients: [{ contact_id: "55555555-5555-4555-8555-555555555555", full_name: "Laura Méndez", first_viewed_at: null, undelivered: false }], first_viewed_at: null, decided_by_name: null, decided_at: null,
  decision_reason_code: null, decision_comment: null, effective_at: null, outcome: null, has_unanswered_messages: false, availability_days: [], client_note: null, auto_advance: true, ...over,
});
