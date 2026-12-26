import { when, longDay, clock, calendarDay } from "@/features/client-portal/dates";
import { givenName, listNames } from "@/features/client-portal/model";
import { REASON_TEXT } from "@/features/client-submissions/model";
import type { InboxItem, View } from "./model";

export const VIEW_LABEL: Readonly<Record<View, string>> = { todo: "Por hacer", waiting: "Esperando", snoozed: "Pospuestos", done: "Hechos" };
export const VIEW_HELP: Readonly<Record<Exclude<View, "todo">, string>> = {
  waiting: "Depende del cliente. Si se atrasa, pasa a «Por hacer»",
  snoozed: "Vuelven solos en su fecha", done: "Lo que se resolvió en los últimos 14 días",
};
export const EMPTY: Readonly<Record<View, { title: string; description: string }>> = {
  todo: { title: "No te falta nada", description: "Lo que dependa de ti aparece aquí solo. No tienes que anotarlo." },
  waiting: { title: "Nadie te debe respuesta", description: "Cuando envíes candidatos a un cliente, aquí ves si ya los abrió." },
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

/** What happened, said as somebody would tell a colleague. */
export function titleOf(item: InboxItem): string {
  const who = givenName(item.contact_name ?? "El cliente"), name = givenName(item.candidates[0].full_name);
  if (item.done) switch (item.done.result) {
    case "answered": return `${who} ya tiene respuesta sobre ${name}`;
    case "advanced": return `${who} aprobó a ${name}`;
    case "moved": return `${name} cambió de etapa`;
    case "discarded": return `${name} quedó fuera`;
  }
  switch (item.kind) {
    case "question": return `${who} pregunta por ${name}`;
    case "to_move": return `Te toca mover a ${name}`;
    case "declined": return `${who} prefiere no avanzar con ${name}`;
    case "undelivered": return `A ${contacts(item)} no le${many(item) ? "s" : ""} llegó tu envío`;
    case "overdue": return `${contacts(item)} no ${many(item) ? "han" : "ha"} respondido`;
    case "waiting": {
      const opened = item.contacts.filter(contact => contact.opened_at);
      if (!opened.length) return `${contacts(item)} no ${many(item) ? "han" : "ha"} abierto tu envío`;
      return `${contacts({ ...item, contacts: opened })} ya ${opened.length > 1 ? "vieron" : "vio"} a ${whom(item)}`;
    }
    case "stalled": return item.candidates_total === 1 ? `${name} lleva ${days(item.candidates[0].business_days_in_stage)} en ${item.stage?.name ?? "su etapa"}` : `${people(item.candidates_total)} sin moverse en ${item.stage?.name ?? "su etapa"}`;
  }
}

export function detailOf(item: InboxItem): string {
  if (item.done) {
    if (item.done.result === "advanced") return `Pasó en automático${item.stage ? ` a ${item.stage.name}` : ""}.`;
    const by = item.done.by_name ? givenName(item.done.by_name) : null;
    if (item.done.result === "answered") return by ? `Contestó ${by}.` : "Se contestó.";
    if (item.done.result === "discarded") return by ? `La decisión fue de ${by}.` : "Se descartó.";
    return `${item.stage ? `Ahora en ${item.stage.name}` : "Sigue en el proceso"}${by ? `. El cambio fue de ${by}` : ""}.`;
  }
  switch (item.kind) {
    case "question": return item.text ?? "";
    case "to_move": return `Le interesa a ${givenName(item.contact_name ?? "el cliente")}.`;
    case "declined": return [REASON_TEXT[item.reason_code ?? ""], item.text && `«${item.text}»`].filter(Boolean).join(". ") || "No dijo el motivo.";
    case "undelivered": return `Enviaste a ${whom(item)}. Confirma su correo.`;
    case "overdue": return `Esperas respuesta por ${whom(item)}.`;
    case "waiting": return item.contacts.some(contact => contact.opened_at) ? "Todavía no responde." : `Enviaste a ${whom(item)}.`;
    case "stalled": return item.candidates_total === 1 ? "Decide si avanza o no." : `${whom(item)}. El que más, ${days(Math.max(...item.candidates.map(candidate => candidate.business_days_in_stage)))}.`;
  }
}

const upper = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
/** The date that matters for this item: when it arrived, until when, or when it comes back. */
export function dateOf(item: InboxItem, zone: string, now = new Date()): string {
  if (item.snoozed_until) return `Vuelve ${soon(item.snoozed_until, zone, now)}`;
  if (item.done) return upper(when(item.done.at, zone, now));
  if (item.kind === "overdue") return `Venció ${when(item.at, zone, now)}`;
  if (item.kind === "waiting" && item.due_at) return `Hasta el ${longDay(item.due_at, zone)}`;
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

/** The headings of a view, in the order the API sends its items. */
export const groupOf = (item: InboxItem, view: View) => view !== "todo" ? null : item.late ? "Se están atrasando" : "Lo más reciente";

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
