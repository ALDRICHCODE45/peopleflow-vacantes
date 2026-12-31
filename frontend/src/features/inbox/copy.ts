import { when, longDay, clock, calendarDay } from "@/features/client-portal/dates";
import { HAPPENED } from "@/features/automations/model";
import { givenName, listNames } from "@/features/client-portal/model";
import { whyNot as teamWhyNot } from "@/features/approvals/model";
import { REASON_TEXT } from "@/features/client-submissions/model";
import { addDays, clock as hour, dayOf, minuteOf, nearDay } from "@/features/interviews/time";
import type { InboxItem, ItemType, View } from "./model";

export const VIEW_LABEL: Readonly<Record<View, string>> = { todo: "Por hacer", waiting: "Esperando", snoozed: "Pospuestos", done: "Hechos" };
export const VIEW_HELP: Readonly<Record<Exclude<View, "todo">, string>> = {
  waiting: "Depende de alguien más. Si un cliente se atrasa, pasa a «Por hacer»",
  snoozed: "Vuelven solos en su fecha", done: "Lo que se resolvió en los últimos 14 días",
};
export const EMPTY: Readonly<Record<View, { title: string; description: string }>> = {
  todo: { title: "No te falta nada", description: "Lo que dependa de ti aparece aquí solo. No tienes que anotarlo." },
  waiting: { title: "Nadie te debe respuesta", description: "Cuando envíes candidatos a un cliente o pidas un visto bueno, aquí ves cómo va." },
  snoozed: { title: "No has pospuesto nada", description: "Si algo puede esperar, posponlo y vuelve solo el día que digas." },
  done: { title: "Todavía no hay nada resuelto", description: "Aquí queda lo que resuelvas durante 14 días." },
};

const days = (count: number) => count === 1 ? "1 día hábil" : `${count} días hábiles`;
const people = (count: number) => count === 1 ? "1 candidato" : `${count} candidatos`;
/** «Mariana», «Mariana y Jorge», «Mariana, Jorge y 3 más». */
export function whom({ candidates, candidates_total: total }: Pick<InboxItem, "candidates" | "candidates_total">): string {
  const names = candidates.map(candidate => givenName(candidate.full_name));
  return total <= 3 && names.length === total ? listNames(names) : `${names.slice(0, 2).join(", ")} y ${total - 2} más`;
}
const contacts = (item: InboxItem) => item.contacts.length ? listNames(item.contacts.map(contact => givenName(contact.full_name))) : "El cliente";
const many = (item: InboxItem) => item.contacts.length > 1;

type Meeting = NonNullable<InboxItem["interview"]>;
export const starts = (meeting: Pick<Meeting, "starts_at">) => new Date(meeting.starts_at);
export const ends = (meeting: Pick<Meeting, "starts_at" | "duration_minutes">) => new Date(starts(meeting).getTime() + meeting.duration_minutes * 60_000);
/** «hoy», «mañana», «el miércoles 6», on the clock of the interviews. */
export function dayWords(at: Date, now = new Date()): string {
  const day = dayOf(at), today = dayOf(now);
  return day === today ? "hoy" : day === addDays(today, 1) ? "mañana" : day === addDays(today, -1) ? "ayer" : `el ${nearDay(day)}`;
}
const atWords = (at: Date, now?: Date) => `${dayWords(at, now)} a las ${hour(minuteOf(at))}`;
/** «contigo», «con Laura y 1 más»: who else, without the candidate. */
export function withWhom(meeting: Meeting): string {
  const others = meeting.guests.filter(guest => guest.kind !== "candidate" && !guest.me);
  return others.length === 0 ? "contigo" : `con ${givenName(others[0].name)}${others.length > 1 ? ` y ${others.length - 1} más` : ""}`;
}
/** Whoever organizes it and comes does not have to answer. */
export const missing = (meeting: Meeting) => meeting.guests.filter(guest => guest.response === "pending" && !guest.me);
export const refused = (meeting: Meeting) => meeting.guests.filter(guest => guest.response === "declined");

/** An interview as a row (who, what happens and the first words) and as a title. */
function interviewWords(item: InboxItem, now = new Date()): { title: string; subject: string; words: string } {
  const meeting = item.interview!, name = givenName(item.candidates[0].full_name), at = starts(meeting), when = atWords(at, now), is = at < now ? `Fue ${when}` : `Es ${when}`;
  if (item.done) {
    const by = item.done.by_name ? ` Lo anotó ${givenName(item.done.by_name)}.` : "", words = `Fue ${when}.${by}`;
    switch (item.done.result) {
      case "took_place": return { title: `La entrevista de ${name} se hizo`, subject: "Su entrevista se hizo", words };
      case "no_show": return { title: `Alguien no llegó a la entrevista de ${name}`, subject: "Alguien no llegó a su entrevista", words };
      default: return { title: `La entrevista de ${name} se cambió de fecha`, subject: "Su entrevista se cambió de fecha", words: `Era ${when}.${by}` };
    }
  }
  switch (item.kind) {
    case "interview_declined": {
      const [no] = refused(meeting), day = dayWords(at, now), words = no?.note ? `«${no.note}»` : `Es ${when}, ${withWhom(meeting)}.`;
      if (!no) return { title: `Alguien no puede ir a la entrevista de ${name}`, subject: "Alguien no puede", words };
      if (no.me) return { title: `No puedes ir a la entrevista de ${name}`, subject: `No puedes ${day}`, words };
      return no.kind === "candidate" ? { title: `${name} no puede ${day}`, subject: `No puede ${when}`, words } : { title: `${givenName(no.name)} no puede ir a la entrevista de ${name}`, subject: `${givenName(no.name)} no puede ${when}`, words };
    }
    case "interview_unconfirmed": {
      const late = missing(meeting), words = `${is}.`;
      if (late.length !== 1) return { title: `Faltan ${late.length} por confirmar la entrevista de ${name}`, subject: `Faltan ${late.length} por confirmar`, words };
      return late[0].kind === "candidate" ? { title: `${name} no ha confirmado su entrevista`, subject: "No ha confirmado su entrevista", words } : { title: `${givenName(late[0].name)} no ha confirmado la entrevista de ${name}`, subject: `Falta que confirme ${givenName(late[0].name)}`, words };
    }
    case "interview_no_link": return { title: `Falta el enlace de la entrevista de ${name}`, subject: "Falta el enlace de su entrevista", words: `${is}, ${withWhom(meeting)}.` };
    case "interview_left": return meeting.process_finished ? { title: `La vacante ya cerró, y la entrevista de ${name} sigue en pie`, subject: "La vacante cerró, y su entrevista sigue en pie", words: `${is}, ${withWhom(meeting)}.` } : { title: `${name} ya no sigue, y su entrevista sigue en pie`, subject: "Ya no sigue, y su entrevista sigue en pie", words: `${is}, ${withWhom(meeting)}.` };
    case "interview_next": return { title: `¿Qué sigue con ${name}?`, subject: "Decide qué sigue", words: `Su entrevista fue ${when}.` };
    default: return { title: `¿Cómo fue la entrevista de ${name}?`, subject: "¿Cómo fue su entrevista?", words: `Fue ${when}, ${withWhom(meeting)}.` };
  }
}

/** «Carlos no ha», «Los dueños no han». */
const answerer = (item: InboxItem) => item.contact_name ? `${givenName(item.contact_name)} no ha` : "Los dueños no han";
const until = (iso: string | null) => iso ? `el ${longDay(iso, Intl.DateTimeFormat().resolvedOptions().timeZone)}` : null;

/** What happened, said as somebody would tell a colleague. */
export function titleOf(item: InboxItem): string {
  if (item.interview) return interviewWords(item).title;
  const who = givenName(item.contact_name ?? "El cliente"), name = givenName(item.candidates[0].full_name);
  if (item.done) switch (item.done.result) {
    case "answered": return `${who} ya tiene respuesta sobre ${name}`;
    case "advanced": return `${who} aprobó a ${name}`;
    case "returned": return `${who} prefirió no avanzar con ${name}`;
    case "approved": return `Le diste el visto bueno a ${name}`;
    case "rejected": return `Dijiste que ${name} no avanza`;
    case "moved": return `${name} cambió de etapa`;
    default: return `${name} quedó fuera`;
  }
  switch (item.kind) {
    case "question": return `${who} pregunta por ${name}`;
    case "to_move": case "team_approved": return `Te toca mover a ${name}`;
    case "approval_question": return `${who} pregunta por ${name}`;
    case "approval": return `¿Avanza ${name}?`;
    case "approval_waiting": return `${answerer(item)} contestado por ${name}`;
    case "team_declined": return `${who} dice que ${name} no avanza`;
    case "declined": return `${who} prefiere no avanzar con ${name}`;
    case "undelivered": return `A ${contacts(item)} no le${many(item) ? "s" : ""} llegó tu envío`;
    case "overdue": return `${contacts(item)} no ${many(item) ? "han" : "ha"} respondido`;
    case "waiting": {
      const opened = item.contacts.filter(contact => contact.opened_at);
      if (!opened.length) return `${contacts(item)} no ${many(item) ? "han" : "ha"} abierto tu envío`;
      return `${contacts({ ...item, contacts: opened })} ya ${opened.length > 1 ? "vieron" : "vio"} a ${whom(item)}`;
    }
    case "stalled": return item.candidates_total === 1 ? `${name} lleva ${days(item.candidates[0].business_days_in_stage)} en ${item.stage?.name ?? "su etapa"}` : `${people(item.candidates_total)} sin moverse en ${item.stage?.name ?? "su etapa"}`;
    case "proposed": return `¿Pasas a ${name} a «${item.proposal?.next_stage.name}»?`;
    case "arrived": return item.candidates_total === 1 ? `${name} llegó a «${item.stage?.name}»` : `${people(item.candidates_total)} llegaron a «${item.stage?.name}»`;
    default: return "Entrevista";
  }
}

/** Why the client said no: the reason they chose and what they wrote. */
const whyNot = (item: InboxItem) => [REASON_TEXT[item.reason_code ?? ""], item.text && `«${item.text}»`].filter(Boolean).join(". ");

export function detailOf(item: InboxItem): string {
  if (item.interview) return interviewWords(item).words;
  if (item.done) {
    if (item.done.result === "advanced") return `Pasó en automático${item.stage ? ` a ${item.stage.name}` : ""}.`;
    // Only who answers has these two: what they said.
    if (item.done.result === "approved") return item.text ? `«${item.text}»` : `En ${item.vacancy.title}.`;
    if (item.done.result === "rejected") return teamWhyNot(item.reason_code, item.text) || "Sin motivo.";
    if (item.done.result === "returned") return [`Regresó en automático${item.stage ? ` a ${item.stage.name}` : ""}`, whyNot(item)].filter(Boolean).join(". ").replace(/([^».])$/, "$1.");
    const by = item.done.by_name ? givenName(item.done.by_name) : null;
    if (item.done.result === "answered") return by ? `Contestó ${by}.` : "Se contestó.";
    if (item.done.result === "discarded") return by ? `La decisión fue de ${by}.` : "Se descartó.";
    return `${item.stage ? `Ahora en ${item.stage.name}` : "Sigue en el proceso"}${by ? `. El cambio fue de ${by}` : ""}.`;
  }
  switch (item.kind) {
    case "question": return item.text ?? "";
    case "to_move": return `Le interesa a ${givenName(item.contact_name ?? "el cliente")}.`;
    case "team_approved": return `${givenName(item.contact_name ?? "El encargado")} dio el visto bueno.`;
    case "team_declined": return teamWhyNot(item.reason_code, item.text) || "No dijo el motivo.";
    case "approval_question": return item.text ? `«${item.text}»` : "";
    case "approval": return item.approval?.asked ? "Preguntaste algo y todavía no te responden." : item.text ? `«${item.text}»` : `Tienes hasta ${until(item.due_at) ?? "que cambie de columna"}.`;
    case "approval_waiting": return item.late ? "Ya se pasó de tiempo. También le aparece al dueño." : `Tiene${item.contact_name ? "" : "n"} hasta ${until(item.due_at) ?? "que cambie de columna"}.`;
    case "declined": return whyNot(item) || "No dijo el motivo.";
    case "undelivered": return `Enviaste a ${whom(item)}. Confirma su correo.`;
    case "overdue": return `Esperas respuesta por ${whom(item)}.`;
    case "waiting": return item.contacts.some(contact => contact.opened_at) ? "Todavía no responde." : `Enviaste a ${whom(item)}.`;
    case "stalled": return item.candidates_total === 1 ? "Decide si avanza o no." : `${whom(item)}. El que más, ${days(Math.max(...item.candidates.map(candidate => candidate.business_days_in_stage)))}.`;
    case "proposed": return item.proposal ? `${HAPPENED[item.proposal.trigger]}.` : "";
    case "arrived": return item.candidates_total === 1 ? `Llegó a «${item.stage?.name}».` : `${whom(item)}. Llegaron a «${item.stage?.name}».`;
    default: return "";
  }
}

const upper = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
/** The date that matters for this item: when it arrived, until when, or when it comes back. */
export function dateOf(item: InboxItem, zone: string, now = new Date()): string {
  if (item.snoozed_until) return `Vuelve ${soon(item.snoozed_until, zone, now)}`;
  if (item.done) return upper(when(item.done.at, zone, now));
  if (item.kind === "overdue") return `Venció ${when(item.at, zone, now)}`;
  if ((item.kind === "waiting" || item.kind === "approval_waiting") && item.due_at) return `Hasta el ${longDay(item.due_at, zone)}`;
  if (item.kind === "stalled") return days(Math.max(...item.candidates.map(candidate => candidate.business_days_in_stage)));
  return upper(when(item.at, zone, now));
}
/** «hoy a las 3:00 p.m.», «mañana a las 9:00 a.m.», «el lunes 11 de enero» */
export function soon(iso: string, zone: string, now = new Date()): string {
  const day = calendarDay(new Date(iso), zone), at = clock(iso, zone);
  if (day === calendarDay(now, zone)) return `hoy a las ${at}`;
  if (day === calendarDay(new Date(now.getTime() + 24 * 60 * 60 * 1000), zone)) return `mañana a las ${at}`;
  return `el ${longDay(iso, zone)}`;
}

export const TYPE_LABEL: Readonly<Record<ItemType, string>> = { question: "Preguntas del cliente", decide: "Te toca decidir", delivery: "Envíos por revisar", stalled: "Detenidos", interview: "Entrevistas" };

const full = (item: InboxItem) => item.contacts.length === 1 ? item.contacts[0].full_name : contacts(item);
/** The row reads like mail: who first, then what happens. Together they say the same as `titleOf`. */
export function rowOf(item: InboxItem): { who: string; subject: string; words: string } {
  if (item.interview) { const { subject, words } = interviewWords(item); return { who: item.candidates[0].full_name, subject, words }; }
  const name = givenName(item.candidates[0].full_name), plural = many(item) ? "n" : "", words = detailOf(item);
  if (item.done) {
    if (item.done.result === "moved" || item.done.result === "discarded") return { who: item.candidates[0].full_name, subject: item.done.result === "moved" ? "Cambió de etapa" : "Quedó fuera", words };
    if (item.done.result === "returned") return { who: item.contact_name ?? "El cliente", subject: `Prefirió no avanzar con ${name}`, words };
    if (item.done.result === "approved" || item.done.result === "rejected") return { who: item.candidates[0].full_name, subject: item.done.result === "approved" ? "Le diste el visto bueno" : "Dijiste que no avanza", words };
    return { who: item.contact_name ?? "El cliente", subject: item.done.result === "answered" ? `Ya tiene respuesta sobre ${name}` : `Aprobó a ${name}`, words };
  }
  const writer = item.contact_name ?? "El cliente";
  switch (item.kind) {
    case "approval_question": return { who: writer, subject: `Pregunta por ${name}`, words };
    case "approval": return { who: item.contact_name ?? item.candidates[0].full_name, subject: item.approval?.asked ? `No ha respondido sobre ${name}` : `Te pide el visto bueno de ${name}`, words };
    case "approval_waiting": return { who: item.contact_name ?? "Los dueños", subject: `${item.contact_name ? "No ha" : "No han"} contestado por ${name}`, words };
    case "team_declined": return { who: item.contact_name ?? "El encargado", subject: `Dice que ${name} no avanza`, words };
    case "team_approved": return { who: item.contact_name ?? "El encargado", subject: `Aprobó a ${name}. Te toca a ti`, words };
    case "question": return { who: writer, subject: `Pregunta por ${name}`, words };
    case "to_move": return { who: writer, subject: `Aprobó a ${name}. Te toca a ti`, words: item.text ? `«${item.text}»` : "Decide a qué etapa pasa." };
    case "declined": return { who: writer, subject: `Prefiere no avanzar con ${name}`, words };
    case "undelivered": return { who: full(item), subject: `No le${many(item) ? "s" : ""} llegó tu envío`, words };
    case "overdue": return { who: full(item), subject: `No ha${plural} respondido por ${whom(item)}`, words: `Venció el ${longDay(item.at, Intl.DateTimeFormat().resolvedOptions().timeZone)}.` };
    case "waiting": {
      const opened = item.contacts.filter(contact => contact.opened_at);
      if (!opened.length) return { who: full(item), subject: `No ha${plural} abierto tu envío`, words };
      return { who: full({ ...item, contacts: opened }), subject: `Ya ${opened.length > 1 ? "vieron" : "vio"} a ${whom(item)}`, words };
    }
    case "stalled": return item.candidates_total === 1
      ? { who: item.candidates[0].full_name, subject: `Lleva ${days(item.candidates[0].business_days_in_stage)} en ${item.stage?.name ?? "su etapa"}`, words }
      : { who: people(item.candidates_total), subject: `Sin moverse en ${item.stage?.name ?? "su etapa"}`, words };
    case "proposed": return { who: item.candidates[0].full_name, subject: `¿Pasa a «${item.proposal?.next_stage.name}»?`, words };
    // What has to be done is what the notice is about.
    case "arrived": return { who: item.candidates_total === 1 ? item.candidates[0].full_name : people(item.candidates_total), subject: item.text ?? "Revisa quién llegó", words };
    default: return { who: item.candidates[0].full_name, subject: "Entrevista", words };
  }
}

const near = (iso: string, zone: string, now: Date): "today" | "yesterday" | "tomorrow" | null => {
  const day = calendarDay(new Date(iso), zone), at = (shift: number) => calendarDay(new Date(now.getTime() + shift * 24 * 60 * 60 * 1000), zone);
  return day === at(0) ? "today" : day === at(-1) ? "yesterday" : day === at(1) ? "tomorrow" : null;
};
/** «10:39 a.m.», «ayer», «20 dic» */
function short(iso: string, zone: string, now: Date, /** The clock of the interviews, beside their own hours. */ exact = false): string {
  const day = near(iso, zone, now);
  if (day === "today") return exact ? hour(minuteOf(new Date(iso))) : clock(iso, zone);
  if (day) return day === "yesterday" ? "ayer" : "mañana";
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: zone }).format(new Date(iso)).replace(" de ", " ").replace(".", "");
}
/** `dateOf` in the width of a row. */
export function shortDateOf(item: InboxItem, zone: string, now = new Date()): string {
  const day = (iso: string) => near(iso, zone, now) === "today" ? "hoy" : short(iso, zone, now);
  if (item.snoozed_until) return `Vuelve ${day(item.snoozed_until)}`;
  if (item.done) return upper(short(item.done.at, zone, now, item.interview !== null));
  if (item.kind === "overdue") return `Venció ${day(item.at)}`;
  if ((item.kind === "waiting" || item.kind === "approval_waiting") && item.due_at) return `Hasta ${day(item.due_at)}`;
  if (item.kind === "stalled") { const most = Math.max(...item.candidates.map(candidate => candidate.business_days_in_stage)); return `${most} ${most === 1 ? "día" : "días"}`; }
  return upper(short(item.at, zone, now, item.interview !== null));
}

/** The headings of a view, in the order the API sends its items. */
export function groupOf(item: InboxItem, view: View, zone: string, now = new Date()): string | null {
  if (view !== "todo") return null;
  if (item.late) return "Se están atrasando";
  const day = near(item.at, zone, now);
  return day === "today" ? "Hoy" : day === "yesterday" ? "Ayer" : "Antes";
}

export type Moment = { key: string; label: string; at: Date };
/** Nine in the morning, on the clock of whoever postpones. */
export const morning = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9);
export function moments(now = new Date()): Moment[] {
  const ahead = (count: number) => morning(new Date(now.getFullYear(), now.getMonth(), now.getDate() + count));
  const monday = ahead((8 - now.getDay()) % 7 || 7);
  const later = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 3);
  return [
    // Later today only while there is a working day left.
    ...(later.getDate() === now.getDate() && later.getHours() <= 18 ? [{ key: "later", label: "Más tarde", at: later }] : []),
    { key: "tomorrow", label: "Mañana", at: ahead(1) },
    // On a Sunday, tomorrow is that Monday.
    ...(monday.getTime() === ahead(1).getTime() ? [] : [{ key: "monday", label: "El lunes", at: monday }]),
  ];
}
