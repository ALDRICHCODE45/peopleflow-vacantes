import { calendarDay, dayParts, longDay } from "@/features/client-portal/dates";
import { givenName, listNames } from "@/features/client-portal/model";
import { ZONE, type Interview } from "./model";

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;

/** «10:30», the hour of the emails: in central Mexico, whatever clock the reader has. */
export const hour = (at: Date) => new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, hour: "numeric", minute: "2-digit", hourCycle: "h23" }).format(at).replace(/^0(?=\d:)/, "");
export const starts = (interview: Interview) => new Date(interview.starts_at);
export const ends = (interview: Interview) => new Date(starts(interview).getTime() + interview.duration_minutes * MINUTE);

/** «hoy», «mañana», «el jueves» within a week, «el jueves 21 de enero» after it. */
export function day(at: Date, now: Date): string {
  const target = calendarDay(at, ZONE), today = calendarDay(now, ZONE);
  const away = Math.round((Date.parse(target) - Date.parse(today)) / DAY);
  if (away === 0) return "hoy";
  if (away === 1) return "mañana";
  const full = longDay(at.toISOString(), ZONE);
  return away > 1 && away < 7 ? `el ${full.split(" ")[0]}` : `el ${full}`;
}

const at = (time: string) => `${time.startsWith("1:") ? "a la" : "a las"} ${time}`;
/** «el jueves a las 10:30» */
export const dayAndHour = (interview: Interview, now: Date) => `${day(starts(interview), now)} ${at(hour(starts(interview)))}`;

export const capital = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
export const fullDay = (interview: Interview) => `${capital(longDay(interview.starts_at, ZONE))}, ${hour(starts(interview))}`;

export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (hours === 0) return `${rest} minutos`;
  return rest === 0 ? `${hours} ${hours === 1 ? "hora" : "horas"}` : `${hours} h ${rest} min`;
}

export const isCandidate = (interview: Interview) => interview.guest.kind === "candidate";
export const recruiterName = (interview: Interview) => givenName(interview.recruiter) || "tu reclutador";
/** «Ana, » or nothing, for whoever has no name. */
export const calling = (interview: Interview, rest: string) => {
  const name = givenName(interview.guest.name);
  return name ? `${name}, ${rest}` : rest.replace(/^(¿?)(.)/, (_, open: string, letter: string) => open + letter.toLocaleUpperCase("es-MX"));
};

/** «Entrevista para Analista en Cerro Alto», with whom it is when it is not theirs. */
export function subject(interview: Interview): string {
  const whom = isCandidate(interview) || !interview.candidate ? "" : ` con ${interview.candidate}`;
  return `Entrevista${whom}${interview.vacancy ? ` para ${interview.vacancy}` : ""}${interview.client ? ` en ${interview.client}` : ""}.`;
}

/** Who else comes. For anybody but the candidate, the candidate is already in the title. */
export const company = (interview: Interview) => listNames(interview.others.filter(other => other.kind !== "candidate" && other.name).map(other => other.name));

/** Only an address of the web is a link: what the recruiter wrote may be anything. */
export function webLink(text: string | null): string | null {
  if (!text || /\s/.test(text.trim())) return null;
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

export interface Where { label: string; detail: string | null; href: string | null; action: string | null }
export function where({ mode, place }: Interview): Where {
  const link = webLink(place), detail = link ? link.replace(/^https?:\/\//, "").replace(/\/$/, "") : place;
  if (mode === "video") return { label: "Videollamada", detail: detail ?? "El enlace te llega antes de empezar", href: link, action: link && "Entrar a la videollamada" };
  if (mode === "in_person") return { label: "En persona", detail, href: link ?? (place && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`), action: place && "Cómo llegar" };
  if (mode === "phone") return { label: "Por teléfono", detail, href: null, action: null };
  return { label: "Entrevista", detail, href: link, action: null };
}

/** What is still to come: nobody promises a reminder that will not leave. */
export function reminders(interview: Interview, now: Date): string {
  const start = starts(interview).getTime();
  const eve = Date.parse(`${calendarDay(new Date(start - DAY), ZONE)}T09:00:00-06:00`);
  if (eve > now.getTime()) return "Te lo recordamos un día antes y media hora antes.";
  return start - 30 * MINUTE > now.getTime() ? "Te lo recordamos media hora antes." : "";
}

/** «viernes 8» and «lunes 11», as they were chosen. */
export const listDays = (days: string[]) => listNames(days.map(value => { const { full } = dayParts(value); return full.split(" ").slice(0, 2).join(" "); }));
