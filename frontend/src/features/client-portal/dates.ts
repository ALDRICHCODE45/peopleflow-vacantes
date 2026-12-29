/** Dates as a person says them, in the reader's own time zone. */
const format = (zone: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-MX", { timeZone: zone, ...options });

export const calendarDay = (at: Date, zone: string) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** «10:52 a.m.» with a space that does not break the line. */
export const clock = (iso: string, zone: string) => format(zone, { hour: "numeric", minute: "2-digit" }).format(new Date(iso)).replace(/\s/g, "\u00a0");

/** Ends a sentence; «10:52 a.m.» already brings its own full stop. */
export const sentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

/** «viernes 8 de enero» */
export const longDay = (iso: string, zone: string) => format(zone, { weekday: "long", day: "numeric", month: "long" }).format(new Date(iso)).replace(",", "");

/** «8 de diciembre», with its year only when it is far enough to doubt it. A calendar day has no hour, so it is read in UTC. */
export function plainDay(day: string, today: string): string {
  const at = new Date(`${day}T12:00:00Z`), far = Math.abs(at.getTime() - new Date(`${today}T12:00:00Z`).getTime()) > 300 * 24 * 60 * 60 * 1000;
  return format("UTC", { day: "numeric", month: "long", ...(far ? { year: "numeric" } : {}) }).format(at);
}

/** «hoy, 9:40 a.m.», «ayer, 9:40 a.m.», «8 de enero» */
export function when(iso: string, zone: string, now = new Date()): string {
  const day = calendarDay(new Date(iso), zone);
  if (day === calendarDay(now, zone)) return `hoy, ${clock(iso, zone)}`;
  if (day === calendarDay(new Date(now.getTime() - 24 * 60 * 60 * 1000), zone)) return `ayer, ${clock(iso, zone)}`;
  return `el ${format(zone, { day: "numeric", month: "long" }).format(new Date(iso))}`;
}

/** A calendar day (`YYYY-MM-DD`) split for a day button; it has no hour, so it is read in UTC. */
export function dayParts(day: string) {
  const at = new Date(`${day}T12:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) => format("UTC", options).format(at).replace(".", "");
  return { weekday: part({ weekday: "short" }), number: String(at.getUTCDate()), month: part({ month: "short" }), full: part({ weekday: "long", day: "numeric", month: "long" }).replace(",", "") };
}
