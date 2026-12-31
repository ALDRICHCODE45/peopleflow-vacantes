import { z } from "zod";

/** The interviews of a recruiter (interviews-v1 §2). What only shows may be new; what decides is exact. */
const id = z.string().uuid(), instant = z.string().datetime({ offset: true });
export const MODES = ["video", "in_person", "phone"] as const;
export type Mode = (typeof MODES)[number];
export const OUTCOMES = ["took_place", "no_show", "to_reschedule"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const MIN_MINUTES = 5, MAX_MINUTES = 720, MAX_GUESTS = 10, MAX_PLACE = 500, MAX_MESSAGE = 1000, MAX_CANCEL = 500;

export const guestSchema = z.object({
  id, kind: z.enum(["candidate", "contact", "member", "other"]), contact_id: id.nullable(), user_id: id.nullable(), me: z.boolean().optional(), name: z.string(), email: z.string().nullable(),
  response: z.enum(["pending", "confirmed", "declined"]), responded_at: instant.nullable(), note: z.string().nullable(), can_days: z.array(z.string()), can_part: z.string().nullable(), leaves_process: z.boolean(), told: z.boolean(),
});
export type Guest = z.infer<typeof guestSchema>;

const client = z.object({ id, kind: z.string(), name: z.string() });
export const interviewSchema = z.object({
  id, vacancy: z.object({ id, title: z.string() }), client: client.nullable(), candidate: z.object({ participation_id: id, full_name: z.string(), active: z.boolean() }),
  starts_at: instant, duration_minutes: z.number().int().positive(), mode: z.string(), place: z.string().nullable(), message: z.string().nullable(),
  status: z.enum(["scheduled", "cancelled"]), outcome: z.enum(OUTCOMES).nullable(), sequence: z.number().int(), version: z.number().int(), mine: z.boolean(), guests: z.array(guestSchema), scheduled_by_name: z.string(),
  can: z.object({ change: z.boolean(), cancel: z.boolean(), outcome: z.boolean() }),
});
export type Interview = z.infer<typeof interviewSchema>;

/** Who the client approved, or whose last interview did not happen, and nobody has put a time to. */
export const waitingSchema = z.object({
  vacancy: z.object({ id, title: z.string() }), client: client.nullable(), candidate: z.object({ participation_id: id, full_name: z.string(), active: z.boolean().optional() }),
  reason: z.string(), client_days: z.array(z.string()), client_note: z.string().nullable(), since: instant,
  /** Who the interview is with, for reason `column` (column-questions-v1 §3). */
  with: z.enum(["recruiter", "client", "both"]).nullable().optional().catch(null),
  /** The column that asks for it. */
  stage: z.object({ id, name: z.string() }).nullable().optional(),
});
export type Waiting = z.infer<typeof waitingSchema>;

/** An active candidate who can be invited, in a vacancy this recruiter may open. */
export const personSchema = waitingSchema.pick({ vacancy: true, client: true, candidate: true });
export type Person = z.infer<typeof personSchema>;
export const MAX_SEARCH = 100;
export const peopleSchema = z.object({ items: z.array(personSchema), unreadable_items: z.number().int().positive().optional() });

export const calendarSchema = z.object({ items: z.array(interviewSchema), to_schedule: z.array(waitingSchema), now: instant, me: id, unreadable_items: z.number().int().positive().optional() });
export type Calendar = z.infer<typeof calendarSchema>;

export const ofVacancySchema = z.object({ items: z.array(interviewSchema), unreadable_items: z.number().int().positive().optional() });

const text = (max: number) => z.string().trim().max(max).nullable();
export const planSchema = z.object({
  starts_at: instant, duration_minutes: z.number().int().min(MIN_MINUTES).max(MAX_MINUTES), mode: z.enum(MODES), place: text(MAX_PLACE), message: text(MAX_MESSAGE),
  guests: z.object({ contact_ids: z.array(id), user_ids: z.array(id), others: z.array(z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().min(3).max(254) })) }).strict(),
  tell_without_email: z.boolean().optional(),
}).strict();
export type Plan = z.infer<typeof planSchema>;
export const newSchema = planSchema.extend({ id, participation_id: id }).strict();
export type New = z.infer<typeof newSchema>;
export const changeSchema = planSchema.extend({ version: z.number().int().positive() }).strict();
export type Change = z.infer<typeof changeSchema>;
