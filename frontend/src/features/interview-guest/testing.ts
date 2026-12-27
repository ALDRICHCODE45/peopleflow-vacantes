import type { Interview } from "./model";

/** An interview as the API gives it to the candidate: Thursday 7 January 2027, 10:30 in central Mexico, read on Tuesday. */
export const interview = (changes: Partial<Interview> = {}): Interview => ({
  state: "open", can_answer: true, guest: { kind: "candidate", name: "Renata Solís Peña" }, agency: "Altavista Talento", recruiter: "Daniela Ríos", vacancy: "Coordinador de Logística",
  client: "Distribuidora Cerro Alto", candidate: "Renata Solís Peña", starts_at: "2027-01-07T16:30:00Z", duration_minutes: 45, mode: "video", place: "https://meet.example/renata", message: "Ten a la mano un ejemplo.",
  cancel_message: null, sequence: 1, answer: { response: "pending", responded_at: null, days: [], part: null, note: null, leaves_process: false }, others: [{ kind: "contact", name: "Laura Méndez" }], now: "2027-01-05T18:00:00Z", ...changes,
});

export const answered = (response: "confirmed" | "declined", more: Partial<Interview["answer"]> = {}) => ({ answer: { response, responded_at: "2027-01-05T18:01:00Z", days: [], part: null, note: null, leaves_process: false, ...more } });

/** Laura, who only reads the first name when she is «otra persona». */
export const outsider = (changes: Partial<Interview> = {}) => interview({ guest: { kind: "other", name: "Laura Méndez" }, candidate: "Renata", others: [{ kind: "candidate", name: "Renata" }], ...changes });
