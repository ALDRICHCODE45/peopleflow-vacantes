import type { Guest, Interview, Waiting } from "./model";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const guest = (kind: Guest["kind"], name: string, response: Guest["response"] = "confirmed", changes: Partial<Guest> = {}): Guest => ({
  id: id(name.length * 100 + kind.length), kind, contact_id: kind === "contact" ? id(7) : null, user_id: kind === "member" ? id(8) : null, me: false, name, email: kind === "other" ? "otra@correo.mx" : null,
  response, responded_at: response === "pending" ? null : "2027-01-05T15:40:00Z", note: null, can_days: [], can_part: null, leaves_process: false, told: true, ...changes,
});
/** Thursday 7 January 2027, 10:30 in central Mexico, 45 minutes, confirmed by both. */
export const interview = (n = 1, changes: Partial<Interview> = {}): Interview => ({
  id: id(n), vacancy: { id: id(90), title: "Coordinador de Logística" }, client: { id: id(80), kind: "client", name: "Distribuidora Cerro Alto" }, candidate: { participation_id: id(1000 + n), full_name: "Paola Garza Ruiz", active: true },
  starts_at: "2027-01-07T16:30:00Z", duration_minutes: 45, mode: "video", place: "https://meet.example/paola", message: null, status: "scheduled", outcome: null, sequence: 1, version: 1, mine: true,
  guests: [guest("candidate", "Paola Garza Ruiz"), guest("contact", "Laura Méndez")], scheduled_by_name: "Daniela Ríos", can: { change: true, cancel: true, outcome: false }, ...changes,
});
export const waiting = (changes: Partial<Waiting> = {}): Waiting => ({
  vacancy: { id: id(90), title: "Coordinador de Logística" }, client: { id: id(80), kind: "client", name: "Distribuidora Cerro Alto" }, candidate: { participation_id: id(2001), full_name: "Ana Sofía Beltrán Ruiz" },
  reason: "approved", client_days: ["2027-01-07", "2027-01-08"], client_note: null, since: "2027-01-04T15:00:00Z", ...changes,
});
