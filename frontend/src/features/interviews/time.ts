import { calendarDay } from "@/features/client-portal/dates";

/**
 * The calendar is drawn in the time of central Mexico, as the emails say it, whatever clock the computer has
 * (interviews-v1 «Zone»). A day is `YYYY-MM-DD` and an hour the minutes since its midnight.
 */
export const ZONE = "America/Mexico_City";
export const DAY_MINUTES = 24 * 60;
const MINUTE = 60_000, DAY = DAY_MINUTES * MINUTE;

export const dayOf = (at: Date) => calendarDay(at, ZONE);

const wall = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function minuteOf(at: Date): number {
  const [hours, minutes] = wall.format(at).split(":").map(Number);
  return hours * 60 + minutes;
}

/** The instant of an hour of a day there. The second pass settles a day on which the clocks change. */
export function instant(day: string, minute: number): Date {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minute * MINUTE;
  let at = wanted;
  for (let pass = 0; pass < 2; pass++) at += wanted - (Date.parse(`${dayOf(new Date(at))}T00:00:00Z`) + minuteOf(new Date(at)) * MINUTE);
  return new Date(at);
}

export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
/** Monday is 0. */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
export const monday = (day: string) => addDays(day, -weekday(day));
export const isDay = (text: string | null | undefined): text is string => !!text && /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) && addDays(text, 0) === text;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** «9:05», the hour of the emails; what ends after midnight says the hour of the next day. */
export const clock = (minute: number) => `${Math.floor(minute / 60) % 24}:${String(minute % 60).padStart(2, "0")}`;
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} ${hours === 1 ? "hora" : "horas"}`;
}

const say = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`)).replace(",", "");
export const longDay = (day: string) => say(day, { weekday: "long", day: "numeric", month: "long" });
export const weekdayName = (day: string) => say(day, { weekday: "long" });
export const shortWeekday = (day: string) => say(day, { weekday: "short" }).replace(".", "");
export const dayNumber = (day: string) => Number(day.slice(8));
const shortMonth = (day: string) => say(day, { month: "short" }).replace(".", "");
/** «ene», for a month that shares its row. */
export const monthLabel = (month: number) => shortMonth(`2026-${String(month).padStart(2, "0")}-01`);
/** Where the calendar lands on another month: today when it is this one, else its first working day. */
export function landing(month: string, today: string): string {
  if (today.startsWith(month)) return today;
  const first = `${month}-01`, day = weekday(first);
  return day < 5 ? first : addDays(first, 7 - day);
}
export const addMonths = (month: string, months: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + months, 1)).toISOString().slice(0, 7);
/** «28 dic al 2 ene», where the whole title does not fit. */
export const shortWeek = (first: string, last: string) => first.slice(0, 7) === last.slice(0, 7) ? `${dayNumber(first)} al ${dayNumber(last)} de ${monthName(last)}` : `${dayNumber(first)} ${shortMonth(first)} al ${dayNumber(last)} ${shortMonth(last)}`;
export const monthName = (day: string) => say(day, { month: "long" });
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
/** «jueves 7», enough inside the week that is on screen. */
export const nearDay = (day: string) => `${weekdayName(day)} ${dayNumber(day)}`;

/** «4 al 8 de enero», «28 de diciembre al 1 de enero de 2027» when the week is not of this year. */
export function weekTitle(first: string, last: string, today: string): string {
  const year = last.slice(0, 4) === today.slice(0, 4) ? "" : ` de ${last.slice(0, 4)}`;
  return first.slice(0, 7) === last.slice(0, 7) ? `${dayNumber(first)} al ${dayNumber(last)} de ${monthName(last)}${year}` : `${dayNumber(first)} de ${monthName(first)} al ${dayNumber(last)} de ${monthName(last)}${year}`;
}
