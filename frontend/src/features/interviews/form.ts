import { givenName, listNames, workingDays } from "@/features/client-portal/model";
import type { Contact, Failure } from "@/features/clients/model";
import type { InterviewSettings } from "@/features/process-templates/model";
import { MAX_GUESTS, MAX_MINUTES, MIN_MINUTES, type Interview, type Mode, type Person, type Plan, type Waiting } from "./model";
import { starts } from "./state";
import { capital, clock, dayOf, instant, minuteOf, nearDay, longDay, daysBetween } from "./time";

/** Who the interview is for, and what is known before asking anything. */
export interface Subject { participation: string; name: string; vacancy: { id: string; title: string }; client: { id: string; name: string; kind: string } | null; days: string[]; changing: Interview | null; /** The one that did not happen: the new one starts as it was. */ like?: Interview; /** Where they are: its column may say how long, how and with whom (column-questions-v1 §3). */ stage?: string | null; with?: With | null }
export type With = "recruiter" | "client" | "both";
export const ofWaiting = (waiting: Waiting): Subject => ({ participation: waiting.candidate.participation_id, name: waiting.candidate.full_name, vacancy: waiting.vacancy, client: waiting.client, days: waiting.client_days, changing: null, stage: waiting.stage?.id ?? null, with: waiting.with ?? null });
export const ofPerson = (person: Person): Subject => ({ participation: person.candidate.participation_id, name: person.candidate.full_name, vacancy: person.vacancy, client: person.client, days: [], changing: null });
export const ofInterview = (interview: Interview): Subject => ({ participation: interview.candidate.participation_id, name: interview.candidate.full_name, vacancy: interview.vacancy, client: interview.client, days: declinedDays(interview), changing: interview });
/** Another date for one that did not happen: a new interview, with the same people and place. */
export const ofRepeat = (interview: Interview): Subject => ({ ...ofInterview(interview), changing: null, like: interview });
/** The days that somebody who said no can. */
const declinedDays = (interview: Interview) => [...new Set(interview.guests.flatMap(guest => guest.response === "declined" ? guest.can_days : []))].sort();

export interface Other { name: string; email: string }
export interface Draft {
  day: string; minute: number | null; minutes: number;
  /** An hour or a length written by hand stays in its field, also when it is one of the shortcuts. */
  freeHour: boolean; freeLength: boolean;
  mode: Mode; places: Record<Mode, string>; message: string; contacts: string[]; me: boolean; others: Other[];
}

export const HOURS = Array.from({ length: 18 }, (_, index) => 9 * 60 + index * 30);
export const LENGTHS = [20, 30, 45, 60, 90, 120];

export function draftOf(subject: Subject, now: Date, settings?: InterviewSettings): Draft {
  const { changing } = subject, today = dayOf(now), places: Draft["places"] = { video: "", in_person: "", phone: "" };
  const before = changing ?? subject.like;
  if (!before) {
    const minutes = settings?.minutes ?? 45;
    const mode: Mode = settings?.mode ?? "video";
    const message = settings?.message ?? "";
    const me = subject.with === "recruiter" || subject.with === "both";
    return { day: subject.days.find(day => day >= today) ?? workingDays(today, 1)[0], minute: null, minutes, freeHour: false, freeLength: !LENGTHS.includes(minutes), mode, places, message, contacts: [], me, others: [] };
  }
  const mode: Mode = before.mode === "in_person" || before.mode === "phone" ? before.mode : "video", at = starts(before), minute = minuteOf(at), gone = at <= now;
  places[mode] = before.place ?? "";
  return {
    day: gone ? subject.days.find(day => day >= today) ?? workingDays(today, 1)[0] : dayOf(at), minute: gone ? null : minute, minutes: before.duration_minutes, freeHour: !gone && !HOURS.includes(minute), freeLength: !LENGTHS.includes(before.duration_minutes), mode, places, message: before.message ?? "",
    contacts: before.guests.flatMap(guest => guest.contact_id ?? []), me: before.guests.some(guest => guest.me), others: before.guests.flatMap(guest => guest.kind === "other" && guest.email ? [{ name: guest.name, email: guest.email }] : []),
  };
}

/** Four near days: those the client can, and the working days that follow. The one chosen is always there, and the one it had. */
export function offeredDays(subject: Subject, draft: Draft, now: Date, kept = draft.day): string[] {
  const today = dayOf(now), can = subject.days.filter(day => day >= today).slice(0, 4);
  const near = [today, ...workingDays(today, 8)].filter(day => !can.includes(day));
  return [...new Set([...can, ...near.slice(0, Math.max(0, 4 - can.length)), kept, draft.day])].sort();
}

export type Problem = { field: "hour" | "length" | "guests"; text: string };
export function problemOf(draft: Draft, now: Date): Problem | null {
  if (draft.minute === null) return { field: "hour", text: "Elige a qué hora empieza." };
  if (instant(draft.day, draft.minute) <= now) return { field: "hour", text: "Esa hora ya pasó." };
  if (draft.minutes < MIN_MINUTES) return { field: "length", text: "Escribe cuánto dura: 5 minutos como mínimo." };
  if (draft.minutes > MAX_MINUTES) return { field: "length", text: "Dura demasiado: 12 horas como máximo." };
  // The candidate is one of them.
  if (1 + draft.contacts.length + draft.others.length + Number(draft.me) > MAX_GUESTS) return { field: "guests", text: `Caben ${MAX_GUESTS} personas. Quita a alguien.` };
  return null;
}

export function planOf(subject: Subject, draft: Draft, me: string): Plan {
  // Members invited from elsewhere stay: this form does not show them and must not lose them.
  const members = subject.changing?.guests.flatMap(guest => guest.kind === "member" && !guest.me && guest.user_id ? [guest.user_id] : []) ?? [];
  return {
    starts_at: instant(draft.day, draft.minute ?? 0).toISOString(), duration_minutes: draft.minutes, mode: draft.mode, place: draft.places[draft.mode].trim() || null, message: draft.message.trim() || null,
    guests: { contact_ids: draft.contacts, user_ids: draft.me ? [...members, me] : members, others: draft.others },
  };
}

/** What the API would change: writing nothing new tells nobody. */
export const isSame = (subject: Subject, draft: Draft, original: Draft) => subject.changing !== null && JSON.stringify(draft) === JSON.stringify(original);

export function invited(subject: Subject, draft: Draft, contacts: readonly Contact[]): string[] {
  const known = new Map([...(subject.changing?.guests.flatMap(guest => guest.contact_id ? [[guest.contact_id, guest.name] as const] : []) ?? []), ...contacts.map(contact => [contact.id, contact.full_name] as const)]);
  return [givenName(subject.name), ...draft.contacts.flatMap(id => known.has(id) ? [givenName(known.get(id)!)] : []), ...draft.others.map(other => givenName(other.name))];
}

/** Whether the change makes everybody answer again (interviews-v1 E8), and whether anybody hears of it at all. */
export function newsOf(changing: Interview, plan: Plan): "ask" | "tell" | "none" {
  const moved = Date.parse(plan.starts_at) !== starts(changing).getTime() || plan.duration_minutes !== changing.duration_minutes || plan.mode !== changing.mode;
  if (moved) return "ask";
  if (plan.place !== changing.place) return plan.mode === "video" ? "tell" : "ask";
  return "none";
}

/** Under the form: exactly who will get an email, before it is sent. */
export function consequence(subject: Subject, draft: Draft, contacts: readonly Contact[], me: string): string {
  const names = invited(subject, draft, contacts), many = names.length > 1;
  if (!subject.changing) return `${listNames(names)} ${many ? "reciben" : "recibe"} la invitación por correo. ${many ? "Les" : "Le"} recordamos un día y media hora antes.`;
  const news = draft.minute === null ? "ask" : newsOf(subject.changing, planOf(subject, draft, me)), kept = new Set(subject.changing.guests.flatMap(guest => guest.contact_id ?? guest.email ?? []));
  const added = [...draft.contacts.filter(id => !kept.has(id)), ...draft.others.filter(other => !kept.has(other.email))].length;
  if (news === "ask") return `Le avisamos del cambio a ${listNames(names)} y ${many ? "les" : "le"} pedimos que ${many ? "confirmen" : "confirme"} otra vez.`;
  if (news === "tell") return `Le mandamos el enlace a ${listNames(names)}. Quien ya confirmó no tiene que responder otra vez.`;
  return added > 0 ? "Solo quien agregaste recibe la invitación." : "Nadie recibe un correo por este cambio.";
}

/** Who is being written, as it would be invited, or what is missing. Nothing written is nobody. */
export function otherOf(written: Other, taken: readonly string[]): { other: Other } | { field: "name" | "email"; text: string } | null {
  const name = written.name.trim(), email = written.email.trim().toLowerCase();
  if (!name && !email) return null;
  if (!name) return { field: "name", text: "Escribe su nombre." };
  if (!isEmail(email)) return { field: "email", text: "Revisa el correo: ahí le llega la invitación." };
  if (taken.some(entry => entry.toLowerCase() === email)) return { field: "email", text: "Ese correo ya está en la lista." };
  return { other: { name, email } };
}

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
export const between = (minute: number, minutes: number) => `de ${clock(minute)} a ${clock(minute + minutes)}`;
/** «Jueves 7, de 10:30 a 11:15», with its month when it is far. */
export function whenOf(draft: Pick<Draft, "day" | "minute" | "minutes">, now: Date): string {
  const day = capital(daysBetween(dayOf(now), draft.day) < 14 ? nearDay(draft.day) : longDay(draft.day));
  return draft.minute === null ? day : `${day}, ${between(draft.minute, draft.minutes)}`;
}

const FIELDS: Readonly<Record<string, string>> = {
  "starts_at:past": "Esa hora ya pasó. Elige otra.", "starts_at:too_far": "Es demasiado lejos: dos años como máximo.", "guests.others:daily_limit": "Tu agencia ya invitó a 50 personas de fuera en 24 horas. Mañana puedes invitar a más, o agrégalas como contactos del cliente.",
  "guests.contact_ids:invalid": "Alguien de la lista ya no es contacto del cliente. Quítalo y vuelve a intentar.", "place:too_long": "La dirección o el enlace es demasiado largo.",
};
/** What happened, and what to do now. A code nobody knows says the plain truth: it was not saved. */
export function failureOf(failure: Failure, changing: boolean): string {
  const known = failure.fields?.map(field => FIELDS[`${field.field}:${field.code}`]).find(Boolean);
  if (known) return known;
  switch (failure.code) {
    case "uncertain": return changing ? "No sabemos si se guardó. Vuelve a intentar: si ya estaba, nadie recibe otro correo." : "No sabemos si se agendó. Vuelve a intentar: no se duplica.";
    case "unauthenticated": return "Tu sesión expiró. Inicia sesión en otra pestaña y vuelve a intentar: lo que escribiste sigue aquí.";
    case "candidate_discarded": return "Esta persona ya no está en el proceso, así que no se puede invitar.";
    case "process_finished": return "El proceso de esta vacante ya terminó.";
    case "vacancy_not_published": return "La vacante no está publicada.";
    case "interview_closed": return "Esta entrevista ya empezó, se canceló o ya dijiste cómo fue.";
    case "not_found": case "team_access_ended": case "forbidden": return "Ya no tienes acceso a esta vacante.";
    default: return changing ? "El cambio no se guardó. Vuelve a intentar." : "No se agendó. Vuelve a intentar.";
  }
}

/** Reads what a conflict brought; anything unexpected is nothing. */
export function withoutEmail(data: unknown): string[] {
  const guests = (data as { guests?: { name?: unknown }[] } | null)?.guests;
  return Array.isArray(guests) ? guests.flatMap(guest => typeof guest?.name === "string" ? [guest.name] : []) : [];
}
