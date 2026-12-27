import { givenName, listNames } from "@/features/client-portal/model";
import type { Guest, Interview, Outcome } from "./model";
import { addDays, DAY_MINUTES, dayOf, minuteOf, weekday } from "./time";

export type Tone = "ok" | "missing" | "no" | "ask" | "done";
export const OUTCOME_LABEL: Readonly<Record<Outcome, string>> = { took_place: "Se hizo", no_show: "No llegó", to_reschedule: "Se cambió de fecha" };

export const starts = (interview: Pick<Interview, "starts_at">) => new Date(interview.starts_at);
export const ends = (interview: Pick<Interview, "starts_at" | "duration_minutes">) => new Date(starts(interview).getTime() + interview.duration_minutes * 60_000);
export const isOver = (interview: Interview, now: Date) => ends(interview) <= now;
export const declined = (interview: Interview) => interview.guests.find(guest => guest.response === "declined");
export const unanswered = (interview: Interview) => interview.guests.filter(guest => guest.response === "pending");

/** The one thing worth knowing of an interview at a glance: what needs somebody goes before what is fine. */
export function standing(interview: Interview, now: Date): { tone: Tone; label: string } {
  if (interview.outcome) return { tone: "done", label: OUTCOME_LABEL[interview.outcome] };
  if (isOver(interview, now)) return { tone: "ask", label: "¿Cómo fue?" };
  const no = declined(interview), missing = unanswered(interview);
  if (no) return { tone: "no", label: no.me ? "No puedes" : `${givenName(no.name)} no puede` };
  if (missing.length > 1) return { tone: "missing", label: "Sin confirmar" };
  if (missing.length === 1) return { tone: "missing", label: missing[0].me ? "Falta que confirmes" : `Falta ${givenName(missing[0].name)}` };
  return { tone: "ok", label: "Confirmada" };
}

/** «con Laura», «contigo»: who else, without the candidate, who is already the title. */
export function withWhom(interview: Interview): string {
  const others = interview.guests.filter(guest => guest.kind !== "candidate");
  if (others.length === 0) return interview.mine ? "contigo" : `con ${givenName(interview.scheduled_by_name)}`;
  if (others.some(guest => guest.me)) return "contigo";
  return `con ${givenName(others[0].name)}${others.length > 1 ? ` y ${others.length - 1} más` : ""}`;
}

export const namesOf = (guests: readonly Guest[]) => listNames(guests.map(guest => guest.me ? "ti" : givenName(guest.name)));

export interface Placed { interview: Interview; from: number; to: number; lane: number; lanes: number }

/** The interviews of one day where they are drawn: what overlaps goes side by side, and what passes midnight ends there. */
export function place(interviews: readonly Interview[], day: string): Placed[] {
  const placed = interviews.filter(interview => dayOf(starts(interview)) === day).map(interview => {
    const from = minuteOf(starts(interview));
    return { interview, from, to: Math.min(DAY_MINUTES, from + interview.duration_minutes), lane: 0, lanes: 1 };
  }).sort((a, b) => a.from - b.from || b.to - a.to || a.interview.id.localeCompare(b.interview.id));
  for (let first = 0; first < placed.length;) {
    let last = first, until = placed[first].to;
    while (last + 1 < placed.length && placed[last + 1].from < until) until = Math.max(until, placed[++last].to);
    const free: number[] = [];
    for (const entry of placed.slice(first, last + 1)) {
      const lane = free.findIndex(end => end <= entry.from);
      entry.lane = lane < 0 ? free.length : lane;
      free[entry.lane] = entry.to;
    }
    for (const entry of placed.slice(first, last + 1)) entry.lanes = free.length;
    first = last + 1;
  }
  return placed;
}

/** What already takes that time, if anything. It is said and never refused (S1.2). */
export function clash(interviews: readonly Interview[], from: Date, minutes: number, skip?: string): Interview | undefined {
  const until = from.getTime() + minutes * 60_000;
  return interviews.find(interview => interview.id !== skip && interview.status === "scheduled" && !interview.outcome && starts(interview).getTime() < until && ends(interview) > from);
}

/** Monday to Friday, and the days of the weekend that have something or are today. */
export function weekDays(first: string, interviews: readonly Interview[], today: string): string[] {
  const busy = new Set(interviews.map(interview => dayOf(starts(interview))));
  const days = Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const sunday = busy.has(days[6]) || days[6] === today;
  return days.filter(day => weekday(day) < 5 || (weekday(day) === 5 ? sunday || busy.has(day) || day === today : sunday));
}

export const OFFICE = { from: 8 * 60, to: 19 * 60 } as const;
/** The hours that are drawn: those of the office, and more when something is out of them. */
export function hoursOf(placed: readonly Pick<Placed, "from" | "to">[]): { from: number; to: number } {
  const from = Math.min(OFFICE.from, ...placed.map(entry => Math.floor(entry.from / 60) * 60));
  return { from, to: Math.max(OFFICE.to, ...placed.map(entry => Math.ceil(entry.to / 60) * 60)) };
}

/** The address of a video call, when what was pasted is one. */
export const webLink = (text: string | null) => { try { const url = new URL(text?.trim() ?? ""); return /^https?:$/.test(url.protocol) && !/\s/.test(text!.trim()) ? url.toString() : null; } catch { return null; } };
