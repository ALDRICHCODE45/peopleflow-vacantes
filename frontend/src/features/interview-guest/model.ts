import { z } from "zod";

/** What somebody invited to an interview may see and answer (interviews-v1 §3). */
export const ZONE = "America/Mexico_City";
export const MAX_DAYS = 14, FARTHEST_DAY = 180, MAX_NOTE = 500;

const person = z.object({ kind: z.string(), name: z.string() });

export const interviewSchema = z.object({
  state: z.enum(["open", "cancelled", "past"]),
  can_answer: z.boolean(),
  guest: person,
  agency: z.string(), recruiter: z.string(), vacancy: z.string(),
  client: z.string().nullable(),
  /** Only a first name for whoever comes from outside. */
  candidate: z.string(),
  starts_at: z.string().datetime({ offset: true }),
  duration_minutes: z.number().int().positive(),
  mode: z.string(),
  place: z.string().nullable(), message: z.string().nullable(), cancel_message: z.string().nullable(),
  /** The interview they are looking at: nobody answers for an hour that moved. */
  sequence: z.number().int(),
  answer: z.object({
    response: z.enum(["pending", "confirmed", "declined"]), responded_at: z.string().datetime({ offset: true }).nullable(),
    days: z.array(z.string()), part: z.string().nullable(), note: z.string().nullable(), leaves_process: z.boolean(),
  }),
  others: z.array(person),
  now: z.string().datetime({ offset: true }),
});
export type Interview = z.infer<typeof interviewSchema>;

export const PARTS = [{ value: "morning", label: "Mañana" }, { value: "afternoon", label: "Tarde" }, { value: "any", label: "Me da igual" }] as const;
export type Part = (typeof PARTS)[number]["value"];

/** The screens of the page, and which one opens. */
export type View = "ask" | "yes" | "no" | "out" | "sent" | "closed";
export type Wish = "si" | "no" | null;

/** The email's button only chooses the screen: answering always takes a tap here, because mail filters open links alone. */
export function firstView(interview: Interview, wish: Wish): View {
  if (!interview.can_answer) return "closed";
  const { response } = interview.answer;
  if (wish === "no" && response !== "declined") return "no";
  if (response === "confirmed") return "yes";
  return response === "declined" && wish !== "si" ? "sent" : "ask";
}
