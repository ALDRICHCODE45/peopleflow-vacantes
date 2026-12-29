import type { Group, Me, Submission } from "./model";
import type { Path, Vacancy } from "./vacancies";

/** Test data only: one candidate and one group with the shapes of the contract. */
export const submission = (over: Partial<Submission> = {}): Submission => ({
  id: "11111111-1111-4111-8111-111111111111", batch_id: "22222222-2222-4222-8222-222222222222", vacancy_title: "Coordinador de Logística", recruiter_name: "Daniela Ríos",
  status: "sent", candidate_name: "Mariana Torres Vega", candidate_role: "Supervisora de Almacén", candidate_current_employer: "Transportes del Bajío", candidate_city: null,
  candidate_experience_years: "8", candidate_can_start: null, candidate_salary: null, candidate_phone: null, candidate_email: null, recruiter_note: "Su equipo la sigue.",
  checklist: [{ label: "Manejo de un WMS", importance: "required", result: "met", note: null }], has_cv: false, cv_type: null, decided_by: null, decided_by_me: false, decided_at: null,
  effective_at: null, can_change: false, withdrawn_at: null, messages: [], ...over,
});

export const group = (items: Submission[], over: Partial<Group["batch"]> = {}): Group => ({
  batch: { id: "22222222-2222-4222-8222-222222222222", vacancy_title: "Coordinador de Logística", recruiter_name: "Daniela Ríos", message: "Laura, ya hablé con ellos.", sent_at: "2027-01-04T15:00:00Z",
    due_at: null, total: items.length, answered: 0, availability_days: [], client_note: null, ...over },
  items,
});

export const me: Me = { contact_name: "Laura Méndez", agency_name: "Altavista Talento", can_decide: true };

export const path = (over: Partial<Path> = {}): Path => ({ searching: 0, reviewing: 0, with_you: 0, advancing: 0, hired: 0, ...over });

export const vacancy = (over: Partial<Vacancy> = {}): Vacancy => ({
  id: "33333333-3333-4333-8333-333333333333", title: "Coordinador de Logística", openings: 1, hired: 0, since: "2026-12-08", target_date: null,
  contact: { name: "Daniela Ríos", email: "daniela@agencia.example" }, path: path(), ...over,
});
